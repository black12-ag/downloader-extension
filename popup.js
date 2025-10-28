// Popup script - handles UI and downloads
let detectedVideos = [];

document.addEventListener('DOMContentLoaded', function() {
    detectVideos();
    
    document.getElementById('refreshBtn').addEventListener('click', function() {
        detectVideos();
    });
});

async function detectVideos() {
    const statusEl = document.getElementById('status');
    const videoListEl = document.getElementById('videoList');
    
    statusEl.className = 'status detecting';
    statusEl.textContent = '🔍 Detecting videos on this page...';
    videoListEl.innerHTML = '';
    
    try {
        // Get current tab
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        
        if (!tab || !tab.id) {
            throw new Error('No active tab found');
        }
        
        // Inject content script and get videos
        const results = await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            function: extractVideosFromPage
        });
        
        detectedVideos = results[0].result || [];
        
        console.log('Detected videos:', detectedVideos);
        
        if (detectedVideos.length > 0) {
            statusEl.className = 'status found';
            statusEl.textContent = `✅ Found ${detectedVideos.length} video(s)!`;
            displayVideos(detectedVideos);
        } else {
            statusEl.className = 'status error';
            statusEl.textContent = '❌ No videos found on this page';
            videoListEl.innerHTML = `
                <div class="empty-state">
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <circle cx="12" cy="12" r="10"></circle>
                        <line x1="12" y1="8" x2="12" y2="12"></line>
                        <line x1="12" y1="16" x2="12.01" y2="16"></line>
                    </svg>
                    <p>No videos detected on this page.<br>Try playing the video first!</p>
                </div>
            `;
        }
    } catch (error) {
        console.error('Detection error:', error);
        statusEl.className = 'status error';
        statusEl.textContent = `❌ Error: ${error.message}`;
        videoListEl.innerHTML = `
            <div class="empty-state">
                <p style="color: #e74c3c;">${error.message}</p>
                <p style="font-size: 12px; margin-top: 10px;">Try refreshing the page and playing the video first.</p>
            </div>
        `;
    }
}

function extractVideosFromPage() {
    // This function runs in the page context
    const videos = [];
    const seen = new Set();
    
    // Find all video elements
    document.querySelectorAll('video').forEach(video => {
        if (video.src && !seen.has(video.src)) {
            seen.add(video.src);
            
            // Get video dimensions
            const width = video.videoWidth || 0;
            const height = video.videoHeight || 0;
            let quality = width && height ? `${width}x${height}` : 'Unknown';
            
            // Get duration
            let duration = '';
            if (video.duration && !isNaN(video.duration) && video.duration !== Infinity) {
                const minutes = Math.floor(video.duration / 60);
                const seconds = Math.floor(video.duration % 60);
                duration = `${minutes}:${seconds.toString().padStart(2, '0')}`;
            }
            
            // Estimate file size (rough estimate: bitrate * duration)
            let sizeEstimate = '';
            if (video.duration && !isNaN(video.duration) && video.duration !== Infinity) {
                // Assume average bitrate of 2 Mbps for video
                const estimatedMB = Math.round((video.duration * 2) / 8);
                sizeEstimate = estimatedMB > 0 ? `~${estimatedMB}MB` : '';
            }
            
            videos.push({
                url: video.src,
                quality: quality,
                type: video.src.includes('.m3u8') ? 'm3u8' : 'mp4',
                duration: duration,
                size: sizeEstimate
            });
        }
        
        // Check video sources
        video.querySelectorAll('source').forEach(source => {
            if (source.src && !seen.has(source.src)) {
                seen.add(source.src);
                
                const width = video.videoWidth || 0;
                const height = video.videoHeight || 0;
                let quality = source.getAttribute('label') || source.getAttribute('title') || source.getAttribute('data-quality');
                
                if (!quality && width && height) {
                    quality = `${width}x${height}`;
                } else if (!quality) {
                    quality = 'Unknown';
                }
                
                let duration = '';
                if (video.duration && !isNaN(video.duration) && video.duration !== Infinity) {
                    const minutes = Math.floor(video.duration / 60);
                    const seconds = Math.floor(video.duration % 60);
                    duration = `${minutes}:${seconds.toString().padStart(2, '0')}`;
                }
                
                let sizeEstimate = source.getAttribute('data-size') || '';
                if (!sizeEstimate && video.duration && !isNaN(video.duration) && video.duration !== Infinity) {
                    const estimatedMB = Math.round((video.duration * 2) / 8);
                    sizeEstimate = estimatedMB > 0 ? `~${estimatedMB}MB` : '';
                }
                
                videos.push({
                    url: source.src,
                    quality: quality,
                    type: source.type || 'video',
                    duration: duration,
                    size: sizeEstimate
                });
            }
        });
    });
    
    // Search page HTML and JavaScript for video URLs
    const html = document.documentElement.innerHTML;
    const scripts = Array.from(document.querySelectorAll('script')).map(s => s.textContent).join('\n');
    const allText = html + '\n' + scripts;
    
    // Find m3u8 URLs with better pattern
    const m3u8Regex = /https?:\/\/[^\s<>"'\)]+\.m3u8[^\s<>"'\)]*/gi;
    const m3u8Matches = allText.match(m3u8Regex) || [];
    m3u8Matches.forEach(url => {
        // Clean up URL
        url = url.split('\\')[0].split('"')[0].split("'")[0];
        if (!seen.has(url) && url.startsWith('http')) {
            seen.add(url);
            // Try to detect quality from URL or nearby text
            let quality = 'HLS Stream';
            const qualityMatch = url.match(/(\d{3,4})[xp]/i) || url.match(/(\d{3,4})$/);
            if (qualityMatch) {
                quality = `${qualityMatch[1]}p`;
            }
            // Look for resolution in nearby text
            const urlIndex = allText.indexOf(url);
            const nearby = allText.substring(Math.max(0, urlIndex - 100), urlIndex + 100);
            const resMatch = nearby.match(/(\d{3,4})\s*[x×]\s*(\d{3,4})/);
            if (resMatch) {
                quality = `${resMatch[1]}x${resMatch[2]}`;
            }
            videos.push({
                url: url,
                quality: quality,
                type: 'm3u8',
                size: 'Stream'
            });
        }
    });
    
    // Find mp4 URLs with better pattern
    const mp4Regex = /https?:\/\/[^\s<>"'\)]+\.mp4[^\s<>"'\)]*/gi;
    const mp4Matches = allText.match(mp4Regex) || [];
    mp4Matches.forEach(url => {
        url = url.split('\\')[0].split('"')[0].split("'")[0];
        if (!seen.has(url) && url.startsWith('http')) {
            seen.add(url);
            let quality = 'MP4';
            // Look for resolution in URL
            const qualityMatch = url.match(/(\d{3,4})[xp]/i) || url.match(/[_-](\d{3,4})[_-]/);
            if (qualityMatch) {
                quality = `${qualityMatch[1]}p`;
            }
            // Look for resolution in nearby text
            const urlIndex = allText.indexOf(url);
            const nearby = allText.substring(Math.max(0, urlIndex - 100), urlIndex + 100);
            const resMatch = nearby.match(/(\d{3,4})\s*[x×]\s*(\d{3,4})/);
            if (resMatch) {
                quality = `${resMatch[1]}x${resMatch[2]}`;
            }
            videos.push({
                url: url,
                quality: quality,
                type: 'mp4',
                size: 'Unknown'
            });
        }
    });
    
    return videos;
}

function displayVideos(videos) {
    const videoListEl = document.getElementById('videoList');
    videoListEl.innerHTML = '';
    
    videos.forEach((video, index) => {
        const videoItem = document.createElement('div');
        videoItem.className = 'video-item';
        
        // Build size/duration info
        let sizeInfo = video.type.toUpperCase();
        if (video.duration) {
            sizeInfo += ` • ⏱️ ${video.duration}`;
        }
        if (video.size) {
            sizeInfo += ` • 💾 ${video.size}`;
        }
        
        videoItem.innerHTML = `
            <div class="video-info">
                <div class="video-quality">📹 ${video.quality}</div>
                <div class="video-size">${sizeInfo}</div>
            </div>
            <div class="video-url">${video.url.substring(0, 60)}...</div>
            <button class="download-btn" data-index="${index}">
                ⬇️ Download Video
            </button>
        `;
        
        videoListEl.appendChild(videoItem);
    });
    
    // Add click handlers
    document.querySelectorAll('.download-btn').forEach(btn => {
        btn.addEventListener('click', function() {
            const index = parseInt(this.getAttribute('data-index'));
            downloadVideo(videos[index]);
        });
    });
}

async function downloadVideo(video) {
    const statusEl = document.getElementById('status');
    
    try {
        // Check if it's a blob URL
        if (video.url.startsWith('blob:')) {
            statusEl.className = 'status detecting';
            statusEl.textContent = '⏳ Downloading video from blob...';
            
            // Get current tab
            const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
            
            // Try to download blob using MediaRecorder or direct fetch
            const results = await chrome.scripting.executeScript({
                target: { tabId: tab.id },
                function: async (blobUrl, quality) => {
                    try {
                        // Fetch the blob
                        const response = await fetch(blobUrl);
                        const blob = await response.blob();
                        
                        // Create object URL and trigger download
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.style.display = 'none';
                        a.href = url;
                        a.download = `video_${quality}_${Date.now()}.mp4`;
                        document.body.appendChild(a);
                        a.click();
                        
                        // Cleanup
                        setTimeout(() => {
                            document.body.removeChild(a);
                            URL.revokeObjectURL(url);
                        }, 100);
                        
                        return { success: true };
                    } catch (e) {
                        return { success: false, error: e.message };
                    }
                },
                args: [video.url, video.quality]
            });
            
            const result = results[0].result;
            
            if (!result.success) {
                throw new Error(result.error || 'Failed to download blob');
            }
            
            statusEl.className = 'status found';
            statusEl.textContent = '✅ Download started! Check your Downloads folder.';
        } else {
            // Regular URL download
            const filename = `video_${video.quality}_${Date.now()}.${video.type === 'm3u8' ? 'mp4' : video.type}`;
            
            chrome.downloads.download({
                url: video.url,
                filename: filename,
                saveAs: true
            }, function(downloadId) {
                if (chrome.runtime.lastError) {
                    statusEl.className = 'status error';
                    statusEl.textContent = '❌ Download failed: ' + chrome.runtime.lastError.message;
                } else {
                    statusEl.className = 'status found';
                    statusEl.textContent = '✅ Download started! Check your Downloads folder.';
                }
            });
        }
    } catch (error) {
        console.error('Download error:', error);
        statusEl.className = 'status error';
        statusEl.textContent = '❌ Download failed: ' + error.message;
    }
}
