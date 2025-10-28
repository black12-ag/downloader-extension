// Content script - runs on every page to detect videos
console.log('Video Downloader Pro: Content script loaded');

// Listen for messages from popup
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'detectVideos') {
        const videos = detectVideosOnPage();
        sendResponse({ videos: videos });
    }
    return true;
});

function detectVideosOnPage() {
    const videos = [];
    const seen = new Set();
    
    // Find all video elements
    document.querySelectorAll('video').forEach(video => {
        if (video.src && !seen.has(video.src)) {
            seen.add(video.src);
            videos.push({
                url: video.src,
                quality: 'Video Element',
                type: 'mp4'
            });
        }
    });
    
    return videos;
}
