// Background service worker to optionally capture credentials from requests
// The options page handles the actual GraphQL requests

let capturedAuthToken = null;

// Open options page when extension icon is clicked
chrome.action.onClicked.addListener((tab) => {
    chrome.runtime.openOptionsPage();
});

// Listen for messages from options page to get captured token
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'getAuthToken') {
        sendResponse({ token: capturedAuthToken });
        return true;
    }
});


// Optionally capture authorization token from GraphQL API requests
// This can be used by the options page if needed
chrome.webRequest.onBeforeSendHeaders.addListener(
    function(details) {
        // Only capture from GraphQL API endpoint
        if (details.url.includes('/api/graphql/v1')) {
            const requestHeaders = details.requestHeaders || [];
            
            // Extract authorization header
            const authHeader = requestHeaders.find(h => h.name.toLowerCase() === 'authorization');
            if (authHeader && authHeader.value) {
                capturedAuthToken = authHeader.value;
                console.log('✅ Authorization token captured:', capturedAuthToken.substring(0, 60) + '...');
            }
        }
    },
    {
        urls: ["https://www.upwork.com/api/graphql/v1*"]
    },
    ["requestHeaders", "extraHeaders"]
);


