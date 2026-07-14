document.addEventListener('DOMContentLoaded', function() {
    // Auth configuration
    const authConfig = {
        userPoolId: window.COGNITO_USER_POOL_ID,
        clientId: window.COGNITO_CLIENT_ID,
        identityPoolId: window.COGNITO_IDENTITY_POOL_ID,
        region: window.REGION,
        domain: window.COGNITO_DOMAIN
    };

    // Auth state
    let isAuthenticated = false;
    let idToken = localStorage.getItem('idToken');
    let accessToken = localStorage.getItem('accessToken');

    // Auth button
    const authButton = document.getElementById('auth-button');

    // Chat functionality
    const chatToggle = document.getElementById('chat-toggle');
    const chatWindow = document.getElementById('chat-window');
    const minimizeChat = document.getElementById('minimize-chat');
    const chatMessages = document.getElementById('chat-messages');
    const userInput = document.getElementById('user-input');
    const sendButton = document.getElementById('send-button');

    // Generate a random session ID for this chat session
    const sessionId = Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);

    // Flag to track if a request is in progress
    let isRequestInProgress = false;

    // Initialize auth state on page load (check token expiry)
    function isTokenValid(token) {
        if (!token) return false;
        try {
            const payload = parseJwt(token);
            return payload.exp && (payload.exp * 1000) > Date.now();
        } catch (e) {
            return false;
        }
    }

    // Handle PKCE auth callback (authorization code flow)
    async function handleAuthCallback() {
        const urlParams = new URLSearchParams(window.location.search);
        const code = urlParams.get('code');
        if (!code) return false;

        const codeVerifier = sessionStorage.getItem('pkce_code_verifier');
        if (!codeVerifier) return false;
        sessionStorage.removeItem('pkce_code_verifier');

        const redirectUri = window.location.origin + '/';
        const tokenEndpoint = `https://${authConfig.domain}/oauth2/token`;

        try {
            const response = await fetch(tokenEndpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: new URLSearchParams({
                    grant_type: 'authorization_code',
                    client_id: authConfig.clientId,
                    code: code,
                    redirect_uri: redirectUri,
                    code_verifier: codeVerifier
                })
            });
            const tokens = await response.json();
            if (tokens.id_token && tokens.access_token) {
                localStorage.setItem('idToken', tokens.id_token);
                localStorage.setItem('accessToken', tokens.access_token);
                idToken = tokens.id_token;
                accessToken = tokens.access_token;
                window.history.replaceState({}, document.title, window.location.pathname);
                updateAuthUI(true);
                return true;
            }
        } catch (e) {
            console.error('Token exchange failed:', e);
        }
        return false;
    }

    // Check for callback code first, otherwise validate existing token
    if (window.location.search.includes('code=')) {
        handleAuthCallback();
    } else {
        updateAuthUI(isTokenValid(idToken));
    }

    // Auth button click handler
    authButton.addEventListener('click', function(e) {
        e.preventDefault();

        if (isAuthenticated) {
            // Sign out
            signOut();
        } else {
            // Sign in - redirect to Cognito hosted UI
            signIn();
        }
    });

    // PKCE helpers for authorization code flow
    function generateCodeVerifier() {
        const array = new Uint8Array(32);
        crypto.getRandomValues(array);
        return btoa(String.fromCharCode(...array)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }

    async function generateCodeChallenge(verifier) {
        const encoder = new TextEncoder();
        const data = encoder.encode(verifier);
        const digest = await crypto.subtle.digest('SHA-256', data);
        return btoa(String.fromCharCode(...new Uint8Array(digest))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }

    // Sign in function - redirect to Cognito with PKCE authorization code flow
    async function signIn() {
        const redirectUri = window.location.origin + '/';
        const codeVerifier = generateCodeVerifier();
        sessionStorage.setItem('pkce_code_verifier', codeVerifier);
        const codeChallenge = await generateCodeChallenge(codeVerifier);
        const hostedUIUrl = `https://${authConfig.domain}/oauth2/authorize?client_id=${authConfig.clientId}&response_type=code&scope=email+openid+profile&redirect_uri=${encodeURIComponent(redirectUri)}&code_challenge_method=S256&code_challenge=${codeChallenge}`;
        window.location.href = hostedUIUrl;
    }

    // Sign out function
    function signOut() {
        // Clear tokens
        localStorage.removeItem('idToken');
        localStorage.removeItem('accessToken');

        // Redirect to Cognito logout
        const redirectUri = window.location.origin + '/';
        const logoutUrl = `https://${authConfig.domain}/logout?client_id=${authConfig.clientId}&logout_uri=${encodeURIComponent(redirectUri)}`;

        window.location.href = logoutUrl;
    }

    // Update UI based on auth state
    function updateAuthUI(authenticated) {
        isAuthenticated = authenticated;

        if (authenticated) {
            authButton.textContent = 'Sign Out';
            // Optionally, parse idToken to get user info
            try {
                const payload = parseJwt(idToken);
                console.log('User authenticated:', payload.email);
                // You could update UI with user info here
            } catch (e) {
                console.error('Error parsing token:', e);
            }
        } else {
            authButton.textContent = 'Sign In';
        }
    }

    // Parse JWT token
    function parseJwt(token) {
        const base64Url = token.split('.')[1];
        const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
        const jsonPayload = decodeURIComponent(atob(base64).split('').map(function(c) {
            return '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2);
        }).join(''));

        return JSON.parse(jsonPayload);
    }

    // Toggle chat window
    chatToggle.addEventListener('click', function() {
        // Check if user is authenticated before opening chat
        if (!isAuthenticated) {
            signIn();
            return;
        }

        chatWindow.classList.add('active');
        chatToggle.style.display = 'none';
        scrollToBottom();
    });

    // Minimize chat window
    minimizeChat.addEventListener('click', function() {
        chatWindow.classList.remove('active');
        chatToggle.style.display = 'flex';
    });

    // Auto-resize the input textarea
    userInput.addEventListener('input', function() {
        this.style.height = 'auto';
        this.style.height = (this.scrollHeight < 80) ? this.scrollHeight + 'px' : '80px';
    });

    // Send message on Enter key (without Shift)
    userInput.addEventListener('keydown', function(e) {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            sendMessage();
        }
    });

    // Send message on button click
    sendButton.addEventListener('click', sendMessage);

    function sendMessage() {
        // Check if user is authenticated
        if (!isAuthenticated) {
            signIn();
            return;
        }

        const message = userInput.value.trim();
        if (!message || isRequestInProgress) return;

        // Set flag to prevent multiple requests
        isRequestInProgress = true;

        // Add user message to chat
        addMessage(message, 'user');

        // Clear input field and reset height
        userInput.value = '';
        userInput.style.height = 'auto';

        // Show loading indicator
        const loadingDiv = document.createElement('div');
        loadingDiv.className = 'message bot loading-indicator-message';

        const messageContent = document.createElement('div');
        messageContent.className = 'message-content';

        const botIcon = document.createElement('span');
        botIcon.className = 'bot-icon';
        botIcon.textContent = '🤖';

        const loadingIndicator = document.createElement('div');
        loadingIndicator.className = 'loading-indicator';

        for (let i = 0; i < 3; i++) {
            const dot = document.createElement('div');
            dot.className = 'dot';
            loadingIndicator.appendChild(dot);
        }

        messageContent.appendChild(botIcon);
        messageContent.appendChild(loadingIndicator);
        loadingDiv.appendChild(messageContent);
        chatMessages.appendChild(loadingDiv);

        scrollToBottom();

        // Call the API Gateway endpoint to invoke the Bedrock Agent
        callBedrockAgentAPI(message)
            .then(completion => {
                removeLoadingIndicator();
                if (completion) {
                    addMessage(completion, 'bot');
                } else {
                    throw new Error("Empty response from agent");
                }
            })
            .catch(error => {
                removeLoadingIndicator();
                addMessage("Sorry, I encountered an error. Please try again later.", 'bot');
                console.error('Error:', error);
            })
            .finally(() => {
                isRequestInProgress = false;
            });
    }

    // Safely remove loading indicator
    function removeLoadingIndicator() {
        // Find and remove all loading indicators to be safe
        const loadingIndicators = document.querySelectorAll('.loading-indicator-message');
        loadingIndicators.forEach(indicator => {
            if (indicator && indicator.parentNode) {
                indicator.parentNode.removeChild(indicator);
            }
        });
    }

    function addMessage(text, sender) {
        const messageDiv = document.createElement('div');
        messageDiv.className = `message ${sender}`;

        const messageContent = document.createElement('div');
        messageContent.className = 'message-content';

        const messageText = document.createElement('div');
        messageText.className = 'message-text';

        // Format code blocks if present
        messageText.appendChild(formatMessage(text));

        if (sender === 'bot') {
            const botIcon = document.createElement('span');
            botIcon.className = 'bot-icon';
            botIcon.textContent = '🤖';
            messageContent.appendChild(botIcon);
        }

        messageContent.appendChild(messageText);
        messageDiv.appendChild(messageContent);

        chatMessages.appendChild(messageDiv);
        scrollToBottom();
    }

    function formatMessage(text) {
        const fragment = document.createDocumentFragment();

        // Split by fenced code blocks
        const parts = text.split(/```([\s\S]*?)```/);

        for (let i = 0; i < parts.length; i++) {
            if (i % 2 === 0) {
                // Regular text — render inline markdown safely via DOMParser
                const rendered = renderInlineMarkdown(parts[i]);
                const parsed = new DOMParser().parseFromString('<div>' + rendered + '</div>', 'text/html');
                const div = parsed.body.firstChild;
                fragment.appendChild(document.adoptNode(div));
            } else {
                // Code block
                const codeBlock = document.createElement('div');
                codeBlock.className = 'code-block';
                codeBlock.textContent = parts[i];
                fragment.appendChild(codeBlock);
            }
        }

        return fragment;
    }

    function escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    function renderInlineMarkdown(text) {
        // Escape HTML entities first to prevent XSS, then apply markdown formatting
        return escapeHtml(text)
            // Headings: ### h3, ## h2
            .replace(/^### (.+)$/gm, '<h3>$1</h3>')
            .replace(/^## (.+)$/gm, '<h2>$1</h2>')
            // Bold: **text** or __text__
            .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
            .replace(/__(.+?)__/g, '<strong>$1</strong>')
            // Italic: *text* or _text_
            .replace(/\*(.+?)\*/g, '<em>$1</em>')
            .replace(/(?<!\w)_(.+?)_(?!\w)/g, '<em>$1</em>')
            // Inline code: `text`
            .replace(/`(.+?)`/g, '<code>$1</code>')
            // Bullet lists: lines starting with - or *
            .replace(/^[\-\*] (.+)$/gm, '<li>$1</li>')
            .replace(/(<li>.*<\/li>\n?)+/g, '<ul>$&</ul>')
            // Numbered lists: lines starting with 1. 2. etc.
            .replace(/^\d+\. (.+)$/gm, '<li>$1</li>')
            .replace(/(<li>.*<\/li>\n?)+/g, function(match) {
                return match.includes('<ul>') ? match : '<ol>' + match + '</ol>';
            })
            // Line breaks (but not after block elements)
            .replace(/\n(?!<)/g, '<br>');
    }

    function scrollToBottom() {
        chatMessages.scrollTop = chatMessages.scrollHeight;
    }

    /**
     * Calls the API Gateway endpoint that invokes the Bedrock Agent.
     * @param {string} message - The user's message
     * @returns {Promise<string>} The agent's response text
     */
    async function callBedrockAgentAPI(message) {
        const apiEndpoint = window.API_ENDPOINT.replace(/\/$/, '') + '/agent';

        const response = await fetch(apiEndpoint, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': idToken
            },
            body: JSON.stringify({
                prompt: message,
                sessionId: sessionId
            })
        });

        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }

        return await response.text();
    }

    // Add car-related functionality
    const viewButtons = document.querySelectorAll('.secondary-button');
    viewButtons.forEach(button => {
        button.addEventListener('click', function() {
            const carName = this.parentElement.querySelector('h3').textContent;
            this.textContent = `${carName} - Coming Soon`;
            this.disabled = true;
        });
    });
});
