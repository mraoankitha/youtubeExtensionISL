const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

// DOM Elements - Get references to all necessary HTML elements
const speechButton = document.getElementById('speechButton');
const buttonText = document.getElementById('buttonText');
const micSvg = document.getElementById('micSvg');
const statusMessage = document.getElementById('statusMessage');
const outputArea = document.getElementById('outputArea');
const messageBox = document.getElementById('messageBox');
const errorMessage = document.getElementById('errorMessage');

let recognition = null;
let isListening = false;
const ISL_CONTAINER_ID = 'islOutputContainer'; // Assumed ID for ISL display element

// Utility function to display temporary messages (instead of using alert())
function showMessage(text, isError = false) {
    errorMessage.textContent = text;
    messageBox.className = isError 
        ? 'mt-4 p-3 bg-red-100 border border-red-400 text-red-700 rounded-lg'
        : 'mt-4 p-3 bg-blue-100 border border-blue-400 text-blue-700 rounded-lg';
    messageBox.style.display = 'block';
    setTimeout(() => {
        messageBox.style.display = 'none';
    }, 5000);
}

// Utility for exponential backoff retries (required for API calls)
async function fetchWithRetry(url, options, maxRetries = 5) {
    for (let i = 0; i < maxRetries; i++) {
        try {
            const response = await fetch(url, options);
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            return response;
        } catch (error) {
            console.warn(`Attempt ${i + 1} failed. Retrying...`);
            if (i === maxRetries - 1) throw error;
            const delay = Math.pow(2, i) * 1000 + Math.random() * 1000;
            await new Promise(resolve => setTimeout(resolve, delay));
        }
    }
}

/**
 * Uses Gemini API to convert transcribed English text into a structured JSON
 * format suitable for an Indian Sign Language (ISL) rendering engine.
 * @param {string} text The transcribed English text.
 */
async function generateISLFormat(text) {
    const apiKey = "";
    const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-05-20:generateContent?key=${apiKey}`;

    const systemPrompt = "You are an expert in Indian Sign Language (ISL) linguistics. Your task is to process English text and convert it into a structured format (ISL Glosses) suitable for a sign language rendering engine. Simplify the English sentence to fit typical ISL syntax (Time-Topic-Comment), tokenize words into signs (GLOSSES), and identify the emotional tone. The output MUST be a JSON array containing a single object following the provided schema.";
    
    const userQuery = `Convert the following English text into ISL format: "${text}"`;

    // Define the JSON schema for structured output to guide the model
    const payload = {
        contents: [{ parts: [{ text: userQuery }] }],
        systemInstruction: {
            parts: [{ text: systemPrompt }]
        },
        generationConfig: {
            responseMimeType: "application/json",
            responseSchema: {
                type: "ARRAY",
                items: {
                    type: "OBJECT",
                    properties: {
                        "simplified_sentence": { 
                            "type": "STRING", 
                            "description": "The transcribed English sentence, simplified to match ISL syntax (e.g., 'I want to eat now' becomes 'NOW I WANT EAT')."
                        },
                        "sign_glosses": {
                            "type": "ARRAY",
                            "description": "A list of sign tokens (glosses) for the simplified sentence, using uppercase English words.",
                            "items": {
                                "type": "OBJECT",
                                "properties": {
                                    "sign": { "type": "STRING", "description": "The ISL gloss (e.g., 'EAT', 'WANT')." },
                                    "category": { "type": "STRING", "description": "The part of speech or sign type (e.g., 'verb', 'noun', 'time')." }
                                },
                                "required": ["sign", "category"]
                            }
                        },
                        "emotion_tone": {
                            "type": "STRING",
                            "description": "The emotional tone suggested by the input text (e.g., 'Neutral', 'Happy', 'Questioning')."
                        }
                    },
                    "required": ["simplified_sentence", "sign_glosses", "emotion_tone"]
                }
            }
        }
    };

    // Find or create the display element for ISL output
    const parentContainer = outputArea.parentElement;
    let displayElement = document.getElementById('isl-display');
    if (!displayElement) {
        displayElement = document.createElement('div');
        displayElement.id = 'isl-display';
        displayElement.className = 'mt-8 p-4 bg-yellow-50 border border-yellow-200 rounded-lg shadow-inner';
        parentContainer.insertBefore(displayElement, messageBox);
    }
    
    // Show loading state
    displayElement.innerHTML = '<div class="flex items-center space-x-2 text-gray-500"><div class="spinner border-t-blue-500 w-5 h-5"></div><p>Converting to ISL format...</p></div>';


    try {
        const response = await fetchWithRetry(apiUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        
        const result = await response.json();
        const candidate = result.candidates?.[0];

        if (candidate && candidate.content?.parts?.[0]?.text) {
            const jsonText = candidate.content.parts[0].text;
            const parsedJson = JSON.parse(jsonText);
            
            // Display the structured output
            displayISLResult(parsedJson[0]);
        } else {
            throw new Error("API returned an unexpected structure or empty content.");
        }
    } catch (error) {
        console.error("Gemini API call failed for ISL conversion:", error);
        // Clean up the loading state and show an error
        displayElement.innerHTML = '';
        showMessage("Failed to generate ISL format. Check console for details.", true);
    }
}

/**
 * Renders the structured ISL result JSON onto the page.
 * @param {object} islData The structured ISL data object.
 */
function displayISLResult(islData) {
    const islDisplay = document.getElementById('isl-display');

    if (!islData) {
        islDisplay.innerHTML = '<p class="text-sm text-yellow-800">No ISL format data generated.</p>';
        return;
    }

    // Build the Sign Glosses list for visual tokenization
    const glossesHtml = islData.sign_glosses.map(gloss => 
        `<span class="inline-block bg-yellow-200 text-yellow-800 text-xs font-semibold px-3 py-1 rounded-full mr-2 mb-2">
            ${gloss.sign} <span class="text-gray-500 font-normal">(${gloss.category})</span>
        </span>`
    ).join('');

    // Extract signs for the player
    const signsToPlay = islData.sign_glosses.map(gloss => gloss.sign).join(' ');

    // Play the signs using the CWASA player
    if (typeof playText === 'function') {
        console.log("Playing signs:", signsToPlay);
        playText(signsToPlay);
    } else {
        console.error("playText function not found. Cannot play animation.");
    }

    islDisplay.innerHTML = `
        <h2 class="text-xl font-bold text-yellow-900 mb-3">
            <span class="text-gray-600 text-base font-normal">ISL-Ready Format:</span>
        </h2>
        
        <div class="mb-4">
            <p class="font-semibold text-sm text-gray-700">Simplified Sentence (ISL Syntax):</p>
            <p class="text-lg font-mono text-yellow-900 bg-yellow-100 p-2 rounded-md border border-yellow-300">
                ${islData.simplified_sentence}
            </p>
        </div>
        
        <div class="mb-4">
            <p class="font-semibold text-sm text-gray-700">Emotion/Tone:</p>
            <p class="text-md text-yellow-900">${islData.emotion_tone}</p>
        </div>
        
        <p class="font-semibold text-sm text-gray-700 mb-2">Sign Gloss Tokens:</p>
        <div class="flex flex-wrap">
            ${glossesHtml}
        </div>
    `;
}

// Sets up the SpeechRecognition object and its handlers
function initializeRecognition() {
    if (!SpeechRecognition) {
        statusMessage.textContent = "Error: Speech Recognition not supported in this browser.";
        speechButton.disabled = true;
        showMessage("Your browser does not support the Web Speech API. Please try Chrome or Edge.", true);
        return null;
    }

    const rec = new SpeechRecognition();
    rec.continuous = true; // Keeps the microphone open until explicitly stopped
    rec.interimResults = false; // Only reports final, confident results
    rec.lang = 'en-US';

    // Handler: When listening starts
    rec.onstart = () => {
        isListening = true;
        speechButton.classList.replace('bg-green-500', 'bg-red-500');
        buttonText.textContent = "STOP";
        micSvg.classList.add('listening'); // Start the pulsing CSS animation
        statusMessage.textContent = "Listening... Speak now.";
        showMessage("Microphone active.", false);
        
        // Clear previous ISL output when a new session starts
        const islDisplay = document.getElementById('isl-display');
        if (islDisplay) islDisplay.innerHTML = '';
    };

    // Handler: When a speech result is returned
    rec.onresult = (event) => {
        const results = event.results;
        let newText = '';
        let hasFinalResult = false;

        // Iterate through all new results
        for (let i = event.resultIndex; i < results.length; i++) {
            const transcript = results[i][0].transcript;
            if (results[i].isFinal) {
                // Add the final transcription to the output
                newText += transcript.trim() + '. ';
                hasFinalResult = true;
            }
        }

        outputArea.value += newText;
        
        // Ensure the text area scrolls to show the latest text
        outputArea.scrollTop = outputArea.scrollHeight;
        
        // NEW: If a final result is available, send the full text for ISL conversion
        if (hasFinalResult && newText.trim().length > 0) {
            // We pass the entire current content of the output area to ensure we convert the complete phrase/sentence
            generateISLFormat(outputArea.value.trim());
        }
    };

    // Handler: When an error occurs
    rec.onerror = (event) => {
        if (event.error !== 'no-speech') {
            // Display errors other than the typical 'no-speech' timeout
            showMessage(`Recognition Error: ${event.error}`, true);
        }
        // The service automatically stops after an error
    };

    // Handler: When listening ends (manually stopped or timed out)
    rec.onend = () => {
        if (isListening) {
            statusMessage.textContent = "Stopped. Click SPEAK NOW to resume.";
            showMessage("Microphone session ended.", false);
        }
        isListening = false;
        // Reset UI to 'ready' state
        speechButton.classList.replace('bg-red-500', 'bg-green-500');
        buttonText.textContent = "SPEAK NOW";
        micSvg.classList.remove('listening');
    };

    return rec;
}

// Function executed when the HTML button is clicked
function toggleSpeechRecognition() {
    if (!recognition) return;

    if (isListening) {
        // Stop the service
        recognition.stop();
    } else {
        // Start the service
        outputArea.value = ''; // Clear output for a new transcription session
        try {
            recognition.start();
        } catch (e) {
            console.error("Attempted to start recognition when already active or starting:", e);
        }
    }
}

// Initialize the recognition service when the script loads
recognition = initializeRecognition();
