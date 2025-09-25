./build.sh
git add .
git commit -m "Pushed to prod."
git push origin master
rclone copy ./bin/game.data r2:telatro-data