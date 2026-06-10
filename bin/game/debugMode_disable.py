# disables debug mode for prod.sh
# i cant make the mistake of pushing to prod with debug mode enabled now!

fileData = open("game.js", "r").read()

open("game.js", "w").write(fileData.replace("DEBUG_MODE = true", "DEBUG_MODE = false"))

print("[debugMode_disable] done")