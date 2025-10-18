#!/bin/bash
# Manual sync script for development (fallback option)

echo "🔄 Development Sync Script"
echo "=========================="
echo ""

# Check if WebODM is running
if ! docker ps | grep -q "webapp"; then
    echo "❌ WebODM webapp container is not running."
    echo "Please start WebODM first with: ./webodm.sh start --dev"
    exit 1
fi

echo "📁 Syncing code changes to running containers..."

# Sync Python files
echo "  → Syncing Python files..."
docker exec webapp /bin/bash -c "cd /webodm && python manage.py collectstatic --noinput --clear > /dev/null 2>&1"

# Restart Django development server if running
echo "  → Checking if Django dev server needs restart..."
if docker exec webapp pgrep -f "runserver" > /dev/null; then
    echo "  → Restarting Django development server..."
    docker exec webapp pkill -f "runserver"
    docker exec webapp /bin/bash -c "cd /webodm && python manage.py runserver 0.0.0.0:8000 &" > /dev/null 2>&1
fi

# Rebuild frontend if needed
if [ "$1" = "--rebuild-frontend" ]; then
    echo "  → Rebuilding frontend assets..."
    docker exec webapp /bin/bash -c "cd /webodm && npm run build-dev"
fi

echo "✅ Sync completed!"
echo ""
echo "💡 Tip: For automatic syncing, use hot reload mode:"
echo "   ./dev-hot.sh"
