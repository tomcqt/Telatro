var Module;

// DEBUG MODE FLAG
const DEBUG_MODE = false;
let a = () => {
  DEBUG_MODE ? console.log("Debug mode enabled!") : null;
};
a();

// silly funny progress bar
function asciiProgressBar(current, total, length = 30) {
  if (total === 0) {
    return "[Error: total is zero]";
  }
  const proportion = current / total;
  const filledLength = Math.round(length * proportion);
  const bar = "#".repeat(filledLength) + "-".repeat(length - filledLength);
  const percent = (proportion * 100).toFixed(1);
  return `[${bar}] ${percent}%`;
}

if (typeof Module === "undefined")
  Module = eval(
    "(function() { try { return Module || {} } catch(e) { return {} } })()"
  );

if (!Module.expectedDataFileDownloads) {
  Module.expectedDataFileDownloads = 0;
  // Module.finishedDataFileDownloads = 0;
}
Module.expectedDataFileDownloads++;
(function () {
  var loadPackage = function (metadata) {
    var PACKAGE_PATH;
    if (typeof window === "object") {
      PACKAGE_PATH = window["encodeURIComponent"](
        window.location.pathname
          .toString()
          .substring(0, window.location.pathname.toString().lastIndexOf("/")) +
          "/"
      );
    } else if (typeof location !== "undefined") {
      // worker
      PACKAGE_PATH = encodeURIComponent(
        location.pathname
          .toString()
          .substring(0, location.pathname.toString().lastIndexOf("/")) + "/"
      );
    } else {
      throw "using preloaded data can only be done on a web page or in a web worker";
    }
    var PACKAGE_NAME = "game.data";
    var REMOTE_PACKAGE_BASE = "game.data";
    if (
      typeof Module["locateFilePackage"] === "function" &&
      !Module["locateFile"]
    ) {
      Module["locateFile"] = Module["locateFilePackage"];
      Module.printErr(
        "warning: you defined Module.locateFilePackage, that has been renamed to Module.locateFile (using your locateFilePackage for now)"
      );
    }

    // var REMOTE_PACKAGE_NAME =
    //   typeof Module["locateFile"] === "function"
    //     ? Module["locateFile"](REMOTE_PACKAGE_BASE)
    //     : (Module["filePackagePrefixURL"] || "") + REMOTE_PACKAGE_BASE;

    // use file from custom cdn if not in DEBUG_MODE
    var REMOTE_PACKAGE_NAME = DEBUG_MODE
      ? typeof Module["locateFile"] === "function"
        ? Module["locateFile"](REMOTE_PACKAGE_BASE)
        : (Module["filePackagePrefixURL"] || "") + REMOTE_PACKAGE_BASE
      : "https://telatro-cdn.tomcat.sh/game.data";

    var REMOTE_PACKAGE_SIZE = metadata.remote_package_size;
    var PACKAGE_UUID = metadata.package_uuid;

    function fetchRemotePackage(packageName, packageSize, callback, errback) {
      var xhr = new XMLHttpRequest();
      xhr.open("GET", packageName, true);
      xhr.responseType = "arraybuffer";
      xhr.onprogress = function (event) {
        var url = packageName;
        var size = packageSize;
        if (event.total) size = event.total;
        if (event.loaded) {
          if (!xhr.addedTotal) {
            xhr.addedTotal = true;
            if (!Module.dataFileDownloads) Module.dataFileDownloads = {};
            Module.dataFileDownloads[url] = {
              loaded: event.loaded,
              total: size,
            };
          } else {
            Module.dataFileDownloads[url].loaded = event.loaded;
          }
          var total = 0;
          var loaded = 0;
          var num = 0;
          for (var download in Module.dataFileDownloads) {
            var data = Module.dataFileDownloads[download];
            total += data.total;
            loaded += data.loaded;
            num++;
          }
          total = Math.ceil((total * Module.expectedDataFileDownloads) / num);
          if (Module["setStatus"])
            Module["setStatus"](
              // "Downloading data... (" + loaded + "/" + total + ")"
              `Downloading data... ${asciiProgressBar(
                loaded,
                total
              )} (${loaded}B/${total}B)`
            );
        } else if (!Module.dataFileDownloads) {
          if (Module["setStatus"]) Module["setStatus"]("Downloading data...");
        }
      };
      xhr.onerror = function (event) {
        throw new Error("NetworkError for: " + packageName);
      };
      xhr.onload = function (event) {
        if (
          xhr.status == 200 ||
          xhr.status == 304 ||
          xhr.status == 206 ||
          (xhr.status == 0 && xhr.response)
        ) {
          // file URLs can return 0
          var packageData = xhr.response;
          callback(packageData);
        } else {
          throw new Error(xhr.statusText + " : " + xhr.responseURL);
        }
      };
      xhr.send(null);
    }

    function handleError(error) {
      console.error("package error:", error);
    }

    function runWithFS() {
      function assert(check, msg) {
        if (!check) throw msg + new Error().stack;
      }
      Module["FS_createPath"]("/", "engine", true, true);
      Module["FS_createPath"]("/", "functions", true, true);
      Module["FS_createPath"]("/", "localization", true, true);
      Module["FS_createPath"]("/", "resources", true, true);
      Module["FS_createPath"]("/resources", "fonts", true, true);
      Module["FS_createPath"]("/resources", "shaders", true, true);
      Module["FS_createPath"]("/resources", "sounds", true, true);
      Module["FS_createPath"]("/resources", "textures", true, true);
      Module["FS_createPath"]("/resources/textures", "1x", true, true);
      Module["FS_createPath"]("/resources/textures/1x", "collabs", true, true);
      Module["FS_createPath"]("/resources/textures", "2x", true, true);
      Module["FS_createPath"]("/resources/textures/2x", "collabs", true, true);

      function DataRequest(start, end, crunched, audio) {
        this.start = start;
        this.end = end;
        this.crunched = crunched;
        this.audio = audio;
      }
      DataRequest.prototype = {
        requests: {},
        open: function (mode, name) {
          this.name = name;
          this.requests[name] = this;
          Module["addRunDependency"]("fp " + this.name);
        },
        send: function () {},
        onload: function () {
          var byteArray = this.byteArray.subarray(this.start, this.end);

          this.finish(byteArray);
        },
        finish: function (byteArray) {
          var that = this;

          Module["FS_createDataFile"](
            this.name,
            null,
            byteArray,
            true,
            true,
            true
          ); // canOwn this data in the filesystem, it is a slide into the heap that will never change
          Module["removeRunDependency"]("fp " + that.name);

          this.requests[this.name] = null;
        },
      };

      var files = metadata.files;
      for (i = 0; i < files.length; ++i) {
        new DataRequest(
          files[i].start,
          files[i].end,
          files[i].crunched,
          files[i].audio
        ).open("GET", files[i].filename);
      }

      var indexedDB =
        window.indexedDB ||
        window.mozIndexedDB ||
        window.webkitIndexedDB ||
        window.msIndexedDB;
      var IDB_RO = "readonly";
      var IDB_RW = "readwrite";
      var DB_NAME = "EM_PRELOAD_CACHE";
      var DB_VERSION = 1;
      var METADATA_STORE_NAME = "METADATA";
      var PACKAGE_STORE_NAME = "PACKAGES";
      function openDatabase(callback, errback) {
        try {
          var openRequest = indexedDB.open(DB_NAME, DB_VERSION);
        } catch (e) {
          return errback(e);
        }
        openRequest.onupgradeneeded = function (event) {
          var db = event.target.result;

          if (db.objectStoreNames.contains(PACKAGE_STORE_NAME)) {
            db.deleteObjectStore(PACKAGE_STORE_NAME);
          }
          var packages = db.createObjectStore(PACKAGE_STORE_NAME);

          if (db.objectStoreNames.contains(METADATA_STORE_NAME)) {
            db.deleteObjectStore(METADATA_STORE_NAME);
          }
          var metadata = db.createObjectStore(METADATA_STORE_NAME);
        };
        openRequest.onsuccess = function (event) {
          var db = event.target.result;
          callback(db);
        };
        openRequest.onerror = function (error) {
          errback(error);
        };
      }

      /* Check if there's a cached package, and if so whether it's the latest available */
      function checkCachedPackage(db, packageName, callback, errback) {
        var transaction = db.transaction([METADATA_STORE_NAME], IDB_RO);
        var metadata = transaction.objectStore(METADATA_STORE_NAME);

        var getRequest = metadata.get("metadata/" + packageName);
        getRequest.onsuccess = function (event) {
          var result = event.target.result;
          if (!result) {
            return callback(false);
          } else {
            return callback(PACKAGE_UUID === result.uuid);
          }
        };
        getRequest.onerror = function (error) {
          errback(error);
        };
      }

      function fetchCachedPackage(db, packageName, callback, errback) {
        var transaction = db.transaction([PACKAGE_STORE_NAME], IDB_RO);
        var packages = transaction.objectStore(PACKAGE_STORE_NAME);

        var getRequest = packages.get("package/" + packageName);
        getRequest.onsuccess = function (event) {
          var result = event.target.result;
          callback(result);
        };
        getRequest.onerror = function (error) {
          errback(error);
        };
      }

      function cacheRemotePackage(
        db,
        packageName,
        packageData,
        packageMeta,
        callback,
        errback
      ) {
        var transaction_packages = db.transaction([PACKAGE_STORE_NAME], IDB_RW);
        var packages = transaction_packages.objectStore(PACKAGE_STORE_NAME);

        var putPackageRequest = packages.put(
          packageData,
          "package/" + packageName
        );
        putPackageRequest.onsuccess = function (event) {
          var transaction_metadata = db.transaction(
            [METADATA_STORE_NAME],
            IDB_RW
          );
          var metadata = transaction_metadata.objectStore(METADATA_STORE_NAME);
          var putMetadataRequest = metadata.put(
            packageMeta,
            "metadata/" + packageName
          );
          putMetadataRequest.onsuccess = function (event) {
            callback(packageData);
          };
          putMetadataRequest.onerror = function (error) {
            errback(error);
          };
        };
        putPackageRequest.onerror = function (error) {
          errback(error);
        };
      }

      function processPackageData(arrayBuffer) {
        Module.finishedDataFileDownloads++;
        assert(arrayBuffer, "Loading data file failed.");
        assert(
          arrayBuffer instanceof ArrayBuffer,
          "bad input to processPackageData"
        );
        var byteArray = new Uint8Array(arrayBuffer);
        var curr;

        // copy the entire loaded file into a spot in the heap. Files will refer to slices in that. They cannot be freed though
        // (we may be allocating before malloc is ready, during startup).
        if (Module["SPLIT_MEMORY"])
          Module.printErr(
            "warning: you should run the file packager with --no-heap-copy when SPLIT_MEMORY is used, otherwise copying into the heap may fail due to the splitting"
          );
        var ptr = Module["getMemory"](byteArray.length);
        Module["HEAPU8"].set(byteArray, ptr);
        DataRequest.prototype.byteArray = Module["HEAPU8"].subarray(
          ptr,
          ptr + byteArray.length
        );

        var files = metadata.files;
        for (i = 0; i < files.length; ++i) {
          DataRequest.prototype.requests[files[i].filename].onload();
        }
        Module["removeRunDependency"]("datafile_game.data");
      }
      Module["addRunDependency"]("datafile_game.data");

      if (!Module.preloadResults) Module.preloadResults = {};

      function preloadFallback(error) {
        console.error(error);
        console.error("falling back to default preload behavior");
        fetchRemotePackage(
          REMOTE_PACKAGE_NAME,
          REMOTE_PACKAGE_SIZE,
          processPackageData,
          handleError
        );
      }

      openDatabase(function (db) {
        checkCachedPackage(
          db,
          PACKAGE_PATH + PACKAGE_NAME,
          function (useCached) {
            Module.preloadResults[PACKAGE_NAME] = { fromCache: useCached };
            if (useCached && !DEBUG_MODE) {
              // disabled cached stuff when in debug mode
              console.info("loading " + PACKAGE_NAME + " from cache");
              fetchCachedPackage(
                db,
                PACKAGE_PATH + PACKAGE_NAME,
                processPackageData,
                preloadFallback
              );
            } else {
              console.info("loading " + PACKAGE_NAME + " from remote");
              fetchRemotePackage(
                REMOTE_PACKAGE_NAME,
                REMOTE_PACKAGE_SIZE,
                function (packageData) {
                  cacheRemotePackage(
                    db,
                    PACKAGE_PATH + PACKAGE_NAME,
                    packageData,
                    { uuid: PACKAGE_UUID },
                    processPackageData,
                    function (error) {
                      console.error(error);
                      processPackageData(packageData);
                    }
                  );
                },
                preloadFallback
              );
            }
          },
          preloadFallback
        );
      }, preloadFallback);

      if (Module["setStatus"]) Module["setStatus"]("Downloading...");
    }
    if (Module["calledRun"]) {
      runWithFS();
    } else {
      if (!Module["preRun"]) Module["preRun"] = [];
      Module["preRun"].push(runWithFS); // FS is not initialized yet, wait for it
    }
  };
  // ignore placeholder (and error) its needed so that it doesnt crash after updating the lua code (gets replaced by setup_loadPackage.py in build.sh)
  loadPackage({"package_uuid":"57dc9945-d76f-4e4f-9f58-42b758119db8","remote_package_size":92936639,"files":[{"filename":"/back.lua","crunched":0,"start":0,"end":12555,"audio":false},{"filename":"/blind.lua","crunched":0,"start":12555,"end":40089,"audio":false},{"filename":"/card.lua","crunched":0,"start":40089,"end":282640,"audio":false},{"filename":"/card_character.lua","crunched":0,"start":282640,"end":287998,"audio":false},{"filename":"/cardarea.lua","crunched":0,"start":287998,"end":320080,"audio":false},{"filename":"/challenges.lua","crunched":0,"start":320080,"end":344012,"audio":false},{"filename":"/conf.lua","crunched":0,"start":344012,"end":344232,"audio":false},{"filename":"/engine/animatedsprite.lua","crunched":0,"start":344232,"end":347504,"audio":false},{"filename":"/engine/controller.lua","crunched":0,"start":347504,"end":408158,"audio":false},{"filename":"/engine/event.lua","crunched":0,"start":408158,"end":415192,"audio":false},{"filename":"/engine/http_manager.lua","crunched":0,"start":415192,"end":415862,"audio":false},{"filename":"/engine/moveable.lua","crunched":0,"start":415862,"end":436393,"audio":false},{"filename":"/engine/node.lua","crunched":0,"start":436393,"end":452110,"audio":false},{"filename":"/engine/object.lua","crunched":0,"start":452110,"end":452776,"audio":false},{"filename":"/engine/particles.lua","crunched":0,"start":452776,"end":459371,"audio":false},{"filename":"/engine/profile.lua","crunched":0,"start":459371,"end":463944,"audio":false},{"filename":"/engine/save_manager.lua","crunched":0,"start":463944,"end":467738,"audio":false},{"filename":"/engine/sound_manager.lua","crunched":0,"start":467738,"end":474666,"audio":false},{"filename":"/engine/sprite.lua","crunched":0,"start":474666,"end":482632,"audio":false},{"filename":"/engine/string_packer.lua","crunched":0,"start":482632,"end":485412,"audio":false},{"filename":"/engine/text.lua","crunched":0,"start":485412,"end":500368,"audio":false},{"filename":"/engine/ui.lua","crunched":0,"start":500368,"end":545665,"audio":false},{"filename":"/functions/UI_definitions.lua","crunched":0,"start":545665,"end":897908,"audio":false},{"filename":"/functions/button_callbacks.lua","crunched":0,"start":897908,"end":1015399,"audio":false},{"filename":"/functions/common_events.lua","crunched":0,"start":1015399,"end":1146553,"audio":false},{"filename":"/functions/misc_functions.lua","crunched":0,"start":1146553,"end":1220101,"audio":false},{"filename":"/functions/state_events.lua","crunched":0,"start":1220101,"end":1296063,"audio":false},{"filename":"/functions/test_functions.lua","crunched":0,"start":1296063,"end":1304212,"audio":false},{"filename":"/game.lua","crunched":0,"start":1304212,"end":1541584,"audio":false},{"filename":"/globals.lua","crunched":0,"start":1541584,"end":1558282,"audio":false},{"filename":"/localization/de.lua","crunched":0,"start":1558282,"end":1712963,"audio":false},{"filename":"/localization/en-us.lua","crunched":0,"start":1712963,"end":1859726,"audio":false},{"filename":"/localization/es_419.lua","crunched":0,"start":1859726,"end":2013288,"audio":false},{"filename":"/localization/es_ES.lua","crunched":0,"start":2013288,"end":2166958,"audio":false},{"filename":"/localization/fr.lua","crunched":0,"start":2166958,"end":2324508,"audio":false},{"filename":"/localization/id.lua","crunched":0,"start":2324508,"end":2476165,"audio":false},{"filename":"/localization/it.lua","crunched":0,"start":2476165,"end":2628031,"audio":false},{"filename":"/localization/ja.lua","crunched":0,"start":2628031,"end":2796428,"audio":false},{"filename":"/localization/ko.lua","crunched":0,"start":2796428,"end":2956501,"audio":false},{"filename":"/localization/nl.lua","crunched":0,"start":2956501,"end":3109272,"audio":false},{"filename":"/localization/pl.lua","crunched":0,"start":3109272,"end":3264158,"audio":false},{"filename":"/localization/pt_BR.lua","crunched":0,"start":3264158,"end":3417540,"audio":false},{"filename":"/localization/ru.lua","crunched":0,"start":3417540,"end":3599411,"audio":false},{"filename":"/localization/zh_CN.lua","crunched":0,"start":3599411,"end":3746818,"audio":false},{"filename":"/localization/zh_TW.lua","crunched":0,"start":3746818,"end":3893860,"audio":false},{"filename":"/main.lua","crunched":0,"start":3893860,"end":3905873,"audio":false},{"filename":"/resources/fonts/GoNotoCJKCore.ttf","crunched":0,"start":3905873,"end":22405845,"audio":false},{"filename":"/resources/fonts/GoNotoCurrent-Bold.ttf","crunched":0,"start":22405845,"end":36939889,"audio":false},{"filename":"/resources/fonts/NotoSans-Bold.ttf","crunched":0,"start":36939889,"end":37522493,"audio":false},{"filename":"/resources/fonts/NotoSansJP-Bold.ttf","crunched":0,"start":37522493,"end":43250321,"audio":false},{"filename":"/resources/fonts/NotoSansKR-Bold.ttf","crunched":0,"start":43250321,"end":49441145,"audio":false},{"filename":"/resources/fonts/NotoSansSC-Bold.ttf","crunched":0,"start":49441145,"end":59991261,"audio":false},{"filename":"/resources/fonts/NotoSansTC-Bold.ttf","crunched":0,"start":59991261,"end":67096573,"audio":false},{"filename":"/resources/fonts/m6x11plus.ttf","crunched":0,"start":67096573,"end":67131638,"audio":false},{"filename":"/resources/gamecontrollerdb.txt","crunched":0,"start":67131638,"end":67529462,"audio":false},{"filename":"/resources/shaders/CRT.fs","crunched":0,"start":67529462,"end":67536732,"audio":false},{"filename":"/resources/shaders/background.fs","crunched":0,"start":67536732,"end":67539252,"audio":false},{"filename":"/resources/shaders/booster.fs","crunched":0,"start":67539252,"end":67544575,"audio":false},{"filename":"/resources/shaders/debuff.fs","crunched":0,"start":67544575,"end":67549739,"audio":false},{"filename":"/resources/shaders/dissolve.fs","crunched":0,"start":67549739,"end":67554008,"audio":false},{"filename":"/resources/shaders/flame.fs","crunched":0,"start":67554008,"end":67556857,"audio":false},{"filename":"/resources/shaders/flash.fs","crunched":0,"start":67556857,"end":67557758,"audio":false},{"filename":"/resources/shaders/foil.fs","crunched":0,"start":67557758,"end":67563693,"audio":false},{"filename":"/resources/shaders/gold_seal.fs","crunched":0,"start":67563693,"end":67564494,"audio":false},{"filename":"/resources/shaders/holo.fs","crunched":0,"start":67564494,"end":67570501,"audio":false},{"filename":"/resources/shaders/hologram.fs","crunched":0,"start":67570501,"end":67576263,"audio":false},{"filename":"/resources/shaders/negative.fs","crunched":0,"start":67576263,"end":67581157,"audio":false},{"filename":"/resources/shaders/negative_shine.fs","crunched":0,"start":67581157,"end":67586067,"audio":false},{"filename":"/resources/shaders/played.fs","crunched":0,"start":67586067,"end":67590857,"audio":false},{"filename":"/resources/shaders/polychrome.fs","crunched":0,"start":67590857,"end":67596683,"audio":false},{"filename":"/resources/shaders/skew.fs","crunched":0,"start":67596683,"end":67597354,"audio":false},{"filename":"/resources/shaders/splash.fs","crunched":0,"start":67597354,"end":67599961,"audio":false},{"filename":"/resources/shaders/vortex.fs","crunched":0,"start":67599961,"end":67600772,"audio":false},{"filename":"/resources/shaders/voucher.fs","crunched":0,"start":67600772,"end":67605601,"audio":false},{"filename":"/resources/sounds/ambientFire1.ogg","crunched":0,"start":67605601,"end":68083932,"audio":true},{"filename":"/resources/sounds/ambientFire2.ogg","crunched":0,"start":68083932,"end":68592429,"audio":true},{"filename":"/resources/sounds/ambientFire3.ogg","crunched":0,"start":68592429,"end":69095986,"audio":true},{"filename":"/resources/sounds/ambientOrgan1.ogg","crunched":0,"start":69095986,"end":69476939,"audio":true},{"filename":"/resources/sounds/button.ogg","crunched":0,"start":69476939,"end":69485072,"audio":true},{"filename":"/resources/sounds/cancel.ogg","crunched":0,"start":69485072,"end":69495152,"audio":true},{"filename":"/resources/sounds/card1.ogg","crunched":0,"start":69495152,"end":69509090,"audio":true},{"filename":"/resources/sounds/card3.ogg","crunched":0,"start":69509090,"end":69520962,"audio":true},{"filename":"/resources/sounds/cardFan2.ogg","crunched":0,"start":69520962,"end":69537431,"audio":true},{"filename":"/resources/sounds/cardSlide1.ogg","crunched":0,"start":69537431,"end":69548359,"audio":true},{"filename":"/resources/sounds/cardSlide2.ogg","crunched":0,"start":69548359,"end":69558242,"audio":true},{"filename":"/resources/sounds/chips1.ogg","crunched":0,"start":69558242,"end":69567226,"audio":true},{"filename":"/resources/sounds/chips2.ogg","crunched":0,"start":69567226,"end":69579343,"audio":true},{"filename":"/resources/sounds/coin1.ogg","crunched":0,"start":69579343,"end":69590652,"audio":true},{"filename":"/resources/sounds/coin2.ogg","crunched":0,"start":69590652,"end":69600378,"audio":true},{"filename":"/resources/sounds/coin3.ogg","crunched":0,"start":69600378,"end":69612041,"audio":true},{"filename":"/resources/sounds/coin4.ogg","crunched":0,"start":69612041,"end":69622566,"audio":true},{"filename":"/resources/sounds/coin5.ogg","crunched":0,"start":69622566,"end":69635668,"audio":true},{"filename":"/resources/sounds/coin6.ogg","crunched":0,"start":69635668,"end":69653719,"audio":true},{"filename":"/resources/sounds/coin7.ogg","crunched":0,"start":69653719,"end":69665034,"audio":true},{"filename":"/resources/sounds/crumple1.ogg","crunched":0,"start":69665034,"end":69679218,"audio":true},{"filename":"/resources/sounds/crumple2.ogg","crunched":0,"start":69679218,"end":69693554,"audio":true},{"filename":"/resources/sounds/crumple3.ogg","crunched":0,"start":69693554,"end":69706838,"audio":true},{"filename":"/resources/sounds/crumple4.ogg","crunched":0,"start":69706838,"end":69719970,"audio":true},{"filename":"/resources/sounds/crumple5.ogg","crunched":0,"start":69719970,"end":69733776,"audio":true},{"filename":"/resources/sounds/crumpleLong1.ogg","crunched":0,"start":69733776,"end":69784914,"audio":true},{"filename":"/resources/sounds/crumpleLong2.ogg","crunched":0,"start":69784914,"end":69839656,"audio":true},{"filename":"/resources/sounds/explosion1.ogg","crunched":0,"start":69839656,"end":69888082,"audio":true},{"filename":"/resources/sounds/explosion_buildup1.ogg","crunched":0,"start":69888082,"end":69919933,"audio":true},{"filename":"/resources/sounds/explosion_release1.ogg","crunched":0,"start":69919933,"end":69951931,"audio":true},{"filename":"/resources/sounds/foil1.ogg","crunched":0,"start":69951931,"end":69960697,"audio":true},{"filename":"/resources/sounds/foil2.ogg","crunched":0,"start":69960697,"end":69970239,"audio":true},{"filename":"/resources/sounds/generic1.ogg","crunched":0,"start":69970239,"end":69977374,"audio":true},{"filename":"/resources/sounds/glass1.ogg","crunched":0,"start":69977374,"end":69994328,"audio":true},{"filename":"/resources/sounds/glass2.ogg","crunched":0,"start":69994328,"end":70011125,"audio":true},{"filename":"/resources/sounds/glass3.ogg","crunched":0,"start":70011125,"end":70027697,"audio":true},{"filename":"/resources/sounds/glass4.ogg","crunched":0,"start":70027697,"end":70045201,"audio":true},{"filename":"/resources/sounds/glass5.ogg","crunched":0,"start":70045201,"end":70062336,"audio":true},{"filename":"/resources/sounds/glass6.ogg","crunched":0,"start":70062336,"end":70080381,"audio":true},{"filename":"/resources/sounds/gold_seal.ogg","crunched":0,"start":70080381,"end":70093665,"audio":true},{"filename":"/resources/sounds/gong.ogg","crunched":0,"start":70093665,"end":70111810,"audio":true},{"filename":"/resources/sounds/highlight1.ogg","crunched":0,"start":70111810,"end":70118997,"audio":true},{"filename":"/resources/sounds/highlight2.ogg","crunched":0,"start":70118997,"end":70132381,"audio":true},{"filename":"/resources/sounds/holo1.ogg","crunched":0,"start":70132381,"end":70144936,"audio":true},{"filename":"/resources/sounds/introPad1.ogg","crunched":0,"start":70144936,"end":70478954,"audio":true},{"filename":"/resources/sounds/magic_crumple.ogg","crunched":0,"start":70478954,"end":70565083,"audio":true},{"filename":"/resources/sounds/magic_crumple2.ogg","crunched":0,"start":70565083,"end":70600413,"audio":true},{"filename":"/resources/sounds/magic_crumple3.ogg","crunched":0,"start":70600413,"end":70624843,"audio":true},{"filename":"/resources/sounds/multhit1.ogg","crunched":0,"start":70624843,"end":70636925,"audio":true},{"filename":"/resources/sounds/multhit2.ogg","crunched":0,"start":70636925,"end":70651877,"audio":true},{"filename":"/resources/sounds/music1.ogg","crunched":0,"start":70651877,"end":73590619,"audio":true},{"filename":"/resources/sounds/music2.ogg","crunched":0,"start":73590619,"end":76205888,"audio":true},{"filename":"/resources/sounds/music3.ogg","crunched":0,"start":76205888,"end":78716946,"audio":true},{"filename":"/resources/sounds/music4.ogg","crunched":0,"start":78716946,"end":81525343,"audio":true},{"filename":"/resources/sounds/music5.ogg","crunched":0,"start":81525343,"end":84371171,"audio":true},{"filename":"/resources/sounds/negative.ogg","crunched":0,"start":84371171,"end":84384369,"audio":true},{"filename":"/resources/sounds/other1.ogg","crunched":0,"start":84384369,"end":84396517,"audio":true},{"filename":"/resources/sounds/paper1.ogg","crunched":0,"start":84396517,"end":84401789,"audio":true},{"filename":"/resources/sounds/polychrome1.ogg","crunched":0,"start":84401789,"end":84431810,"audio":true},{"filename":"/resources/sounds/slice1.ogg","crunched":0,"start":84431810,"end":84440307,"audio":true},{"filename":"/resources/sounds/splash_buildup.ogg","crunched":0,"start":84440307,"end":84779866,"audio":true},{"filename":"/resources/sounds/tarot1.ogg","crunched":0,"start":84779866,"end":84788987,"audio":true},{"filename":"/resources/sounds/tarot2.ogg","crunched":0,"start":84788987,"end":84799809,"audio":true},{"filename":"/resources/sounds/timpani.ogg","crunched":0,"start":84799809,"end":84814000,"audio":true},{"filename":"/resources/sounds/voice1.ogg","crunched":0,"start":84814000,"end":84821084,"audio":true},{"filename":"/resources/sounds/voice10.ogg","crunched":0,"start":84821084,"end":84828175,"audio":true},{"filename":"/resources/sounds/voice11.ogg","crunched":0,"start":84828175,"end":84835164,"audio":true},{"filename":"/resources/sounds/voice2.ogg","crunched":0,"start":84835164,"end":84842184,"audio":true},{"filename":"/resources/sounds/voice3.ogg","crunched":0,"start":84842184,"end":84849283,"audio":true},{"filename":"/resources/sounds/voice4.ogg","crunched":0,"start":84849283,"end":84856646,"audio":true},{"filename":"/resources/sounds/voice5.ogg","crunched":0,"start":84856646,"end":84863841,"audio":true},{"filename":"/resources/sounds/voice6.ogg","crunched":0,"start":84863841,"end":84870960,"audio":true},{"filename":"/resources/sounds/voice7.ogg","crunched":0,"start":84870960,"end":84878021,"audio":true},{"filename":"/resources/sounds/voice8.ogg","crunched":0,"start":84878021,"end":84885185,"audio":true},{"filename":"/resources/sounds/voice9.ogg","crunched":0,"start":84885185,"end":84892351,"audio":true},{"filename":"/resources/sounds/whoosh.ogg","crunched":0,"start":84892351,"end":84902263,"audio":true},{"filename":"/resources/sounds/whoosh1.ogg","crunched":0,"start":84902263,"end":84915165,"audio":true},{"filename":"/resources/sounds/whoosh2.ogg","crunched":0,"start":84915165,"end":84928013,"audio":true},{"filename":"/resources/sounds/whoosh_long.ogg","crunched":0,"start":84928013,"end":85042194,"audio":true},{"filename":"/resources/sounds/win.ogg","crunched":0,"start":85042194,"end":85078760,"audio":true},{"filename":"/resources/textures/1x/8BitDeck.png","crunched":0,"start":85078760,"end":85139899,"audio":false},{"filename":"/resources/textures/1x/8BitDeck_opt2.png","crunched":0,"start":85139899,"end":85212434,"audio":false},{"filename":"/resources/textures/1x/BlindChips.png","crunched":0,"start":85212434,"end":85392309,"audio":false},{"filename":"/resources/textures/1x/Enhancers.png","crunched":0,"start":85392309,"end":85471660,"audio":false},{"filename":"/resources/textures/1x/Jokers.png","crunched":0,"start":85471660,"end":86136911,"audio":false},{"filename":"/resources/textures/1x/ShopSignAnimation.png","crunched":0,"start":86136911,"end":86151067,"audio":false},{"filename":"/resources/textures/1x/Tarots.png","crunched":0,"start":86151067,"end":86282739,"audio":false},{"filename":"/resources/textures/1x/Vouchers.png","crunched":0,"start":86282739,"end":86376483,"audio":false},{"filename":"/resources/textures/1x/balatro.png","crunched":0,"start":86376483,"end":86420021,"audio":false},{"filename":"/resources/textures/1x/balatro_alt.png","crunched":0,"start":86420021,"end":86454841,"audio":false},{"filename":"/resources/textures/1x/boosters.png","crunched":0,"start":86454841,"end":86654638,"audio":false},{"filename":"/resources/textures/1x/chips.png","crunched":0,"start":86654638,"end":86661877,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AC_1.png","crunched":0,"start":86661877,"end":86670705,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AC_2.png","crunched":0,"start":86670705,"end":86679531,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AU_1.png","crunched":0,"start":86679531,"end":86686890,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AU_2.png","crunched":0,"start":86686890,"end":86696028,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_BUG_1.png","crunched":0,"start":86696028,"end":86706360,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_BUG_2.png","crunched":0,"start":86706360,"end":86717925,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_C7_1.png","crunched":0,"start":86717925,"end":86727227,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_C7_2.png","crunched":0,"start":86727227,"end":86736505,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CL_1.png","crunched":0,"start":86736505,"end":86745825,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CL_2.png","crunched":0,"start":86745825,"end":86754613,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CR_1.png","crunched":0,"start":86754613,"end":86763347,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CR_2.png","crunched":0,"start":86763347,"end":86772756,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CYP_1.png","crunched":0,"start":86772756,"end":86781515,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CYP_2.png","crunched":0,"start":86781515,"end":86790292,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_D2_1.png","crunched":0,"start":86790292,"end":86799021,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_D2_2.png","crunched":0,"start":86799021,"end":86807805,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DBD_1.png","crunched":0,"start":86807805,"end":86816931,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DBD_2.png","crunched":0,"start":86816931,"end":86826303,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DS_1.png","crunched":0,"start":86826303,"end":86834198,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DS_2.png","crunched":0,"start":86834198,"end":86842118,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DTD_1.png","crunched":0,"start":86842118,"end":86850148,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DTD_2.png","crunched":0,"start":86850148,"end":86858280,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_EG_1.png","crunched":0,"start":86858280,"end":86864123,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_EG_2.png","crunched":0,"start":86864123,"end":86870213,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_FO_1.png","crunched":0,"start":86870213,"end":86879539,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_FO_2.png","crunched":0,"start":86879539,"end":86889180,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_PC_1.png","crunched":0,"start":86889180,"end":86897332,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_PC_2.png","crunched":0,"start":86897332,"end":86905804,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_R_1.png","crunched":0,"start":86905804,"end":86917171,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_R_2.png","crunched":0,"start":86917171,"end":86929157,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SK_1.png","crunched":0,"start":86929157,"end":86939622,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SK_2.png","crunched":0,"start":86939622,"end":86949969,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STP_1.png","crunched":0,"start":86949969,"end":86958574,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STP_2.png","crunched":0,"start":86958574,"end":86967183,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STS_1.png","crunched":0,"start":86967183,"end":86976642,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STS_2.png","crunched":0,"start":86976642,"end":86986813,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SV_1.png","crunched":0,"start":86986813,"end":86996427,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SV_2.png","crunched":0,"start":86996427,"end":87006674,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TBoI_1.png","crunched":0,"start":87006674,"end":87014752,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TBoI_2.png","crunched":0,"start":87014752,"end":87022491,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TW_1.png","crunched":0,"start":87022491,"end":87031700,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TW_2.png","crunched":0,"start":87031700,"end":87040785,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_VS_1.png","crunched":0,"start":87040785,"end":87048247,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_VS_2.png","crunched":0,"start":87048247,"end":87057399,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_WF_1.png","crunched":0,"start":87057399,"end":87066007,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_WF_2.png","crunched":0,"start":87066007,"end":87076155,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_XR_1.png","crunched":0,"start":87076155,"end":87085964,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_XR_2.png","crunched":0,"start":87085964,"end":87095704,"audio":false},{"filename":"/resources/textures/1x/gamepad_ui.png","crunched":0,"start":87095704,"end":87136821,"audio":false},{"filename":"/resources/textures/1x/icons.png","crunched":0,"start":87136821,"end":87150333,"audio":false},{"filename":"/resources/textures/1x/localthunk-logo.png","crunched":0,"start":87150333,"end":87308153,"audio":false},{"filename":"/resources/textures/1x/playstack-logo.png","crunched":0,"start":87308153,"end":87481940,"audio":false},{"filename":"/resources/textures/1x/stickers.png","crunched":0,"start":87481940,"end":87491415,"audio":false},{"filename":"/resources/textures/1x/tags.png","crunched":0,"start":87491415,"end":87502208,"audio":false},{"filename":"/resources/textures/1x/ui_assets.png","crunched":0,"start":87502208,"end":87503803,"audio":false},{"filename":"/resources/textures/1x/ui_assets_opt2.png","crunched":0,"start":87503803,"end":87505383,"audio":false},{"filename":"/resources/textures/2x/8BitDeck.png","crunched":0,"start":87505383,"end":87665521,"audio":false},{"filename":"/resources/textures/2x/8BitDeck_opt2.png","crunched":0,"start":87665521,"end":87835182,"audio":false},{"filename":"/resources/textures/2x/BlindChips.png","crunched":0,"start":87835182,"end":88338348,"audio":false},{"filename":"/resources/textures/2x/Enhancers.png","crunched":0,"start":88338348,"end":88485390,"audio":false},{"filename":"/resources/textures/2x/Jokers.png","crunched":0,"start":88485390,"end":89876504,"audio":false},{"filename":"/resources/textures/2x/ShopSignAnimation.png","crunched":0,"start":89876504,"end":89912323,"audio":false},{"filename":"/resources/textures/2x/Tarots.png","crunched":0,"start":89912323,"end":90197630,"audio":false},{"filename":"/resources/textures/2x/Vouchers.png","crunched":0,"start":90197630,"end":90413634,"audio":false},{"filename":"/resources/textures/2x/balatro.png","crunched":0,"start":90413634,"end":90491449,"audio":false},{"filename":"/resources/textures/2x/balatro_alt.png","crunched":0,"start":90491449,"end":90558355,"audio":false},{"filename":"/resources/textures/2x/boosters.png","crunched":0,"start":90558355,"end":90893554,"audio":false},{"filename":"/resources/textures/2x/chips.png","crunched":0,"start":90893554,"end":90907220,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AC_1.png","crunched":0,"start":90907220,"end":90924535,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AC_2.png","crunched":0,"start":90924535,"end":90941887,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AU_1.png","crunched":0,"start":90941887,"end":90957579,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AU_2.png","crunched":0,"start":90957579,"end":90974736,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_BUG_1.png","crunched":0,"start":90974736,"end":90993710,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_BUG_2.png","crunched":0,"start":90993710,"end":91013871,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_C7_1.png","crunched":0,"start":91013871,"end":91031320,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_C7_2.png","crunched":0,"start":91031320,"end":91049058,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CL_1.png","crunched":0,"start":91049058,"end":91066978,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CL_2.png","crunched":0,"start":91066978,"end":91084009,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CR_1.png","crunched":0,"start":91084009,"end":91100866,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CR_2.png","crunched":0,"start":91100866,"end":91118317,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CYP_1.png","crunched":0,"start":91118317,"end":91136223,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CYP_2.png","crunched":0,"start":91136223,"end":91154072,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_D2_1.png","crunched":0,"start":91154072,"end":91170976,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_D2_2.png","crunched":0,"start":91170976,"end":91187934,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DBD_1.png","crunched":0,"start":91187934,"end":91205535,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DBD_2.png","crunched":0,"start":91205535,"end":91223341,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DS_1.png","crunched":0,"start":91223341,"end":91239956,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DS_2.png","crunched":0,"start":91239956,"end":91256598,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DTD_1.png","crunched":0,"start":91256598,"end":91272213,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DTD_2.png","crunched":0,"start":91272213,"end":91287985,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_EG_1.png","crunched":0,"start":91287985,"end":91301476,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_EG_2.png","crunched":0,"start":91301476,"end":91315314,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_FO_1.png","crunched":0,"start":91315314,"end":91333213,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_FO_2.png","crunched":0,"start":91333213,"end":91351551,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_PC_1.png","crunched":0,"start":91351551,"end":91368571,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_PC_2.png","crunched":0,"start":91368571,"end":91385614,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_R_1.png","crunched":0,"start":91385614,"end":91406222,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_R_2.png","crunched":0,"start":91406222,"end":91428034,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SK_1.png","crunched":0,"start":91428034,"end":91447648,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SK_2.png","crunched":0,"start":91447648,"end":91466318,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STP_1.png","crunched":0,"start":91466318,"end":91483277,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STP_2.png","crunched":0,"start":91483277,"end":91500274,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STS_1.png","crunched":0,"start":91500274,"end":91518328,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STS_2.png","crunched":0,"start":91518328,"end":91537616,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SV_1.png","crunched":0,"start":91537616,"end":91555248,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SV_2.png","crunched":0,"start":91555248,"end":91573520,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TBoI_1.png","crunched":0,"start":91573520,"end":91589926,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TBoI_2.png","crunched":0,"start":91589926,"end":91606310,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TW_1.png","crunched":0,"start":91606310,"end":91623522,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TW_2.png","crunched":0,"start":91623522,"end":91640714,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_VS_1.png","crunched":0,"start":91640714,"end":91656253,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_VS_2.png","crunched":0,"start":91656253,"end":91673475,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_WF_1.png","crunched":0,"start":91673475,"end":91691010,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_WF_2.png","crunched":0,"start":91691010,"end":91709953,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_XR_1.png","crunched":0,"start":91709953,"end":91728591,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_XR_2.png","crunched":0,"start":91728591,"end":91746309,"audio":false},{"filename":"/resources/textures/2x/gamepad_ui.png","crunched":0,"start":91746309,"end":91864128,"audio":false},{"filename":"/resources/textures/2x/icons.png","crunched":0,"start":91864128,"end":91896401,"audio":false},{"filename":"/resources/textures/2x/localthunk-logo.png","crunched":0,"start":91896401,"end":92397151,"audio":false},{"filename":"/resources/textures/2x/playstack-logo.png","crunched":0,"start":92397151,"end":92855735,"audio":false},{"filename":"/resources/textures/2x/stickers.png","crunched":0,"start":92855735,"end":92883693,"audio":false},{"filename":"/resources/textures/2x/tags.png","crunched":0,"start":92883693,"end":92904166,"audio":false},{"filename":"/resources/textures/2x/ui_assets.png","crunched":0,"start":92904166,"end":92907601,"audio":false},{"filename":"/resources/textures/2x/ui_assets_opt2.png","crunched":0,"start":92907601,"end":92911036,"audio":false},{"filename":"/resources/textures/README.txt","crunched":0,"start":92911036,"end":92911465,"audio":false},{"filename":"/tag.lua","crunched":0,"start":92911465,"end":92936604,"audio":false},{"filename":"/version.jkr","crunched":0,"start":92936604,"end":92936639,"audio":false}]});
})();
