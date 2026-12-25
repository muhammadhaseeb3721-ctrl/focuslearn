#!/bin/bash
# Start the FocusLearn API Server

cd "$(dirname "$0")"

# Activate virtual environment
source venv/bin/activate

# Check if .env file exists and has API key
if [ ! -f .env ]; then
    echo "⚠️  Warning: .env file not found!"
    echo "Please create a .env file with your GEMINI_API_KEY"
    echo "Example:"
    echo "  GEMINI_API_KEY=your_gemini_api_key_here"
    exit 1
fi

# Check if API key is set (not the placeholder)
if grep -q "GEMINI_API_KEY=your_gemini_api_key_here" .env 2>/dev/null || ! grep -q "^GEMINI_API_KEY=.\\+" .env 2>/dev/null; then
    echo "⚠️  Warning: Please set your GEMINI_API_KEY in .env file"
    echo "Get your API key from Google AI Studio: https://aistudio.google.com/apikey"
    echo ""
    echo "Current .env content:"
    grep GEMINI_API_KEY .env 2>/dev/null | sed 's/=.*$/=***HIDDEN***/'
    exit 1
fi

echo "🚀 Starting FocusLearn API Server..."
echo "📍 API will be available at http://localhost:8000"
echo ""

# Start the server
python3 api_server.py

