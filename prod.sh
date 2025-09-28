./build.sh
cd bin/game
echo "Executing debugMode_disable.py"
python3 scripts/debugMode_disable.py
cd ../..
echo "Pushing to GitHub..."
git add .
git commit -m "Pushed to prod."
git push origin master
echo "Pushing to R2 bucket..."
rclone copy ./bin/game/game.data r2:telatro-data