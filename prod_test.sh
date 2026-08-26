node build.js
mkdir bin/game/scripts
cp -r mod/scripts bin/game
cd bin/game
echo "Executing debugMode_disable.py"
python3 scripts/debugMode_disable.py
echo "Executing versionNumber_change.py"
python3 scripts/versionNumber_change.py
cd ../..
rm -rf bin/game/scripts