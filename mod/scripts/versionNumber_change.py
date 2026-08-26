# changes the __TELATRO_VERSION__ string in the game/index.html file to the
# proper version from globals.lua

globalsLua = open("../../globals.lua", "r").read()
version = globalsLua.split("\n")[1].split(" ")[2].replace('"', "")

oldFile = open("index.html", "r").read()
newFile = oldFile.replace("__TELATRO_VERSION__", version)

open("index.html", "w").write(newFile)

print("[versionNumber_change] success.")
