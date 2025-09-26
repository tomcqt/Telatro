oldFile = open("game.js", "r").read()
newFile = open("game_gen.js", "r").read()
print("[setup_loadPackage] Loaded files.")

stolenLoadPackage = "loadPackage" + newFile.split("loadPackage")[2].split("\n")[0]
print("[setup_loadPackage] found data")

print("[setup_loadPackage] grafting data")
open("game.js", "w").write(oldFile.replace("/*loadpackage*/", stolenLoadPackage))

print("[setup_loadPackage] done.")