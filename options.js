// Options page script for making GraphQL requests

let authToken = null;
let cookies = null;
let requestInterval = null;

// GraphQL query for user saved searches - minimal fields to avoid permission errors
const GRAPHQL_QUERY = {
    query: `
  query($queryParams: UserSavedSearchesParams) {
    userSavedSearches(params: $queryParams) {
      results {
        id
        title
        description
        engagement
        duration
        publishedOn:publishedDateTime
        skills {
          name
        }
      }
      paging {
        total
        count
      }
    }
  }
`,
    variables: {
        queryParams: {}
    }
};

// Helper function to get cookie value
function getCookieValue(cookieString, cookieName) {
    const cookies = cookieString.split(';');
    for (let cookie of cookies) {
        const [name, value] = cookie.trim().split('=');
        if (name === cookieName) {
            return value;
        }
    }
    return null;
}

// Get credentials from cookies and background script
async function getCredentials() {
    try {
        // First, try to get token from background script (captured from actual requests)
        try {
            const response = await chrome.runtime.sendMessage({ action: 'getAuthToken' });
            if (response && response.token) {
                authToken = response.token;
                console.log('✅ Using token from background script');
            }
        } catch (e) {
            // Background script might not have token yet
        }
        
        // Get all cookies for upwork.com
        const allCookies = await chrome.cookies.getAll({ domain: '.upwork.com' });
        
        // Build cookie string
        cookies = allCookies.map(c => `${c.name}=${c.value}`).join('; ');
        
        // If we don't have token from background, try to get from cookies
        if (!authToken) {
            const tokenSources = [
                { name: 'oauth2_global_js_token', format: (v) => `bearer ${v}` },
                { name: 'master_access_token', format: (v) => {
                    if (v && v.includes('oauth2v2_')) {
                        const tokenPart = v.split('.').pop();
                        return `bearer ${tokenPart}`;
                    }
                    return null;
                }},
                { name: 'visitor_signup_gql_token', format: (v) => `bearer ${v}` }
            ];
            
            for (const source of tokenSources) {
                const cookie = allCookies.find(c => c.name === source.name);
                if (cookie && cookie.value) {
                    const token = source.format(cookie.value);
                    if (token) {
                        authToken = token;
                        console.log(`✅ Using token from cookie: ${source.name}`);
                        return true;
                    }
                }
            }
        }
        
        return authToken !== null;
    } catch (error) {
        console.error('Error getting credentials:', error);
        return false;
    }
}

// Show status message
function showStatus(message, type = 'info') {
    const statusEl = document.getElementById('status');
    statusEl.textContent = message;
    statusEl.className = `status ${type}`;
    statusEl.style.display = 'block';
    
    if (type === 'info') {
        setTimeout(() => {
            statusEl.style.display = 'none';
        }, 3000);
    }
}

// Make GraphQL request
async function makeGraphQLRequest() {
    if (!authToken || !cookies) {
        const hasCreds = await getCredentials();
        if (!hasCreds) {
            showStatus('⚠️ Credentials not available. Please visit upwork.com first.', 'error');
            return;
        }
    }

    try {
        showStatus('🔄 Making request...', 'info');
        
        const response = await fetch('https://www.upwork.com/api/graphql/v1', {
            method: 'POST',
            headers: {
                'accept': 'application/json, text/plain, */*',
                'accept-language': 'en-US,en;q=0.9,ar-EG;q=0.8,ar;q=0.7',
                'authorization': authToken,
                'content-type': 'application/json',
                'cookie': cookies,
                'origin': 'https://www.upwork.com',
                'referer': 'https://www.upwork.com/nx/find-work/',
                'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36'
            },
            body: JSON.stringify(GRAPHQL_QUERY)
        });

        const data = await response.json();
        
        if (data.errors) {
            const errorMsg = data.errors[0]?.message || 'Unknown error';
            showStatus(`❌ Error: ${errorMsg}`, 'error');
            displayError(data.errors);
            return;
        }
        
        if (data.data && data.data.userSavedSearches) {
            const results = data.data.userSavedSearches.results || [];
            const paging = data.data.userSavedSearches.paging || {};
            
            showStatus(`✅ Found ${paging.total || 0} jobs`, 'success');
            displayResults(results, paging);
        } else {
            showStatus('⚠️ No data received', 'error');
        }
        
    } catch (error) {
        console.error('Error making GraphQL request:', error);
        showStatus(`❌ Request failed: ${error.message}`, 'error');
    }
}

// Display results
function displayResults(results, paging) {
    const container = document.getElementById('resultsContainer');
    
    if (results.length === 0) {
        container.innerHTML = '<div class="empty">No jobs found</div>';
        return;
    }
    
    let html = `
        <div class="results-header">
            <h2>Job Results</h2>
            <div class="stats">
                <span class="stat-item">Total: ${paging.total || results.length}</span>
                <span class="stat-item">Last updated: ${new Date().toLocaleTimeString()}</span>
            </div>
        </div>
        <div class="jobs-grid">
    `;
    
    results.forEach(job => {
        const amount = job.amount?.amount || 'Not specified';
        const engagement = job.engagement || 'N/A';
        const duration = job.durationLabel || job.duration || 'N/A';
        const applicants = job.totalApplicants || 0;
        const location = job.locations && job.locations.length > 0 
            ? `${job.locations[0].city || ''} ${job.locations[0].country || ''}`.trim()
            : 'Remote';
        const skills = job.skills && job.skills.length > 0
            ? job.skills.slice(0, 3).map(s => s.prettyName || s.name).join(', ')
            : '';
        
        html += `
            <div class="job-card">
                <div class="job-title">${job.title || 'Untitled Job'}</div>
                <div class="job-meta">
                    <span>💰 ${amount}</span>
                    <span>⏱️ ${engagement}</span>
                    <span>📅 ${duration}</span>
                    <span>👥 ${applicants} applicants</span>
                    <span>📍 ${location}</span>
                </div>
                ${skills ? `<div style="margin-top: 8px; font-size: 12px; color: #888;">Skills: ${skills}</div>` : ''}
                ${job.description ? `<div class="job-description">${job.description.substring(0, 250)}${job.description.length > 250 ? '...' : ''}</div>` : ''}
            </div>
        `;
    });
    
    html += '</div>';
    container.innerHTML = html;
}

// Display error
function displayError(errors) {
    const container = document.getElementById('resultsContainer');
    let html = '<div class="error-details">';
    errors.forEach((error, index) => {
        html += `<div><strong>Error ${index + 1}:</strong> ${error.message || 'Unknown error'}</div>`;
        if (error.extensions) {
            html += `<div style="margin-top: 5px; font-size: 11px;">${JSON.stringify(error.extensions, null, 2)}</div>`;
        }
    });
    html += '</div>';
    container.innerHTML = html;
}

// Start periodic requests
function startPeriodicRequests() {
    const startBtn = document.getElementById('startBtn');
    const stopBtn = document.getElementById('stopBtn');
    
    startBtn.disabled = true;
    stopBtn.disabled = false;
    
    // Make initial request
    makeGraphQLRequest();
    
    // Then make requests every 10 seconds
    requestInterval = setInterval(() => {
        makeGraphQLRequest();
    }, 10000);
    
    showStatus('🚀 Started periodic requests (every 10 seconds)', 'success');
}

// Stop periodic requests
function stopPeriodicRequests() {
    const startBtn = document.getElementById('startBtn');
    const stopBtn = document.getElementById('stopBtn');
    
    if (requestInterval) {
        clearInterval(requestInterval);
        requestInterval = null;
    }
    
    startBtn.disabled = false;
    stopBtn.disabled = true;
    
    showStatus('⏹️ Stopped periodic requests', 'info');
}

// Event listeners
document.addEventListener('DOMContentLoaded', async () => {
    // Try to get credentials on load
    const hasCreds = await getCredentials();
    if (hasCreds) {
        showStatus('✅ Credentials loaded', 'success');
    } else {
        showStatus('⚠️ Please visit upwork.com to load credentials', 'error');
    }
    
    // Button listeners
    document.getElementById('startBtn').addEventListener('click', startPeriodicRequests);
    document.getElementById('stopBtn').addEventListener('click', stopPeriodicRequests);
    
    // Clean up on close
    window.addEventListener('beforeunload', () => {
        if (requestInterval) {
            clearInterval(requestInterval);
        }
    });
});

