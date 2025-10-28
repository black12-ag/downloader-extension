// Background service worker
console.log('Video Downloader Pro: Background service worker loaded');

// Listen for extension icon clicks
chrome.action.onClicked.addListener((tab) => {
    console.log('Extension icon clicked on tab:', tab.id);
});

// Monitor downloads
chrome.downloads.onChanged.addListener((delta) => {
    if (delta.state && delta.state.current === 'complete') {
        console.log('Download completed:', delta.id);
    }
});
