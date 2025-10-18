#!/bin/bash
# Quick start script for hot reload development mode

echo "🚀 Starting WebODM in Hot Reload Development Mode"
echo "================================================"
echo ""
echo "This will:"
echo "✅ Start WebODM with automatic Python file watching"
echo "✅ Enable frontend hot reloading for JS/CSS changes"
echo "✅ Mount your source code directly into containers"
echo "✅ Automatically restart Django server on Python changes"
echo ""
echo "Access your development server at: http://localhost:8000"
echo "Webpack dev server at: http://localhost:3001"
echo "LiveReload port: 35729"
echo ""
echo "Press Ctrl+C to stop all services"
echo ""

# Start WebODM in hot reload mode
./webodm.sh start --hot-reload "$@"
