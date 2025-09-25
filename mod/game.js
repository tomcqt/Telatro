var Module;

// DEBUG MODE FLAG
const DEBUG_MODE = false; // (set to false before pushing)

let a = () => {
  DEBUG_MODE ? console.log("Debug mode enabled!") : null;
};
a();

if (typeof Module === "undefined")
  Module = eval(
    "(function() { try { return Module || {} } catch(e) { return {} } })()"
  );

if (!Module.expectedDataFileDownloads) {
  Module.expectedDataFileDownloads = 0;
  Module.finishedDataFileDownloads = 0;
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
              "Downloading data... (" + loaded + "/" + total + ")"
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
  loadPackage({
    package_uuid: "59c8cf3f-d826-4f43-88cd-20d934820b5e",
    remote_package_size: 92935638,
    files: [
      {
        filename: "/back.lua",
        crunched: 0,
        start: 0,
        end: 12555,
        audio: false,
      },
      {
        filename: "/blind.lua",
        crunched: 0,
        start: 12555,
        end: 40089,
        audio: false,
      },
      {
        filename: "/card.lua",
        crunched: 0,
        start: 40089,
        end: 282640,
        audio: false,
      },
      {
        filename: "/card_character.lua",
        crunched: 0,
        start: 282640,
        end: 287998,
        audio: false,
      },
      {
        filename: "/cardarea.lua",
        crunched: 0,
        start: 287998,
        end: 320080,
        audio: false,
      },
      {
        filename: "/challenges.lua",
        crunched: 0,
        start: 320080,
        end: 344012,
        audio: false,
      },
      {
        filename: "/conf.lua",
        crunched: 0,
        start: 344012,
        end: 344222,
        audio: false,
      },
      {
        filename: "/engine/animatedsprite.lua",
        crunched: 0,
        start: 344222,
        end: 347494,
        audio: false,
      },
      {
        filename: "/engine/controller.lua",
        crunched: 0,
        start: 347494,
        end: 408148,
        audio: false,
      },
      {
        filename: "/engine/event.lua",
        crunched: 0,
        start: 408148,
        end: 415182,
        audio: false,
      },
      {
        filename: "/engine/http_manager.lua",
        crunched: 0,
        start: 415182,
        end: 415852,
        audio: false,
      },
      {
        filename: "/engine/moveable.lua",
        crunched: 0,
        start: 415852,
        end: 436383,
        audio: false,
      },
      {
        filename: "/engine/node.lua",
        crunched: 0,
        start: 436383,
        end: 452100,
        audio: false,
      },
      {
        filename: "/engine/object.lua",
        crunched: 0,
        start: 452100,
        end: 452766,
        audio: false,
      },
      {
        filename: "/engine/particles.lua",
        crunched: 0,
        start: 452766,
        end: 459361,
        audio: false,
      },
      {
        filename: "/engine/profile.lua",
        crunched: 0,
        start: 459361,
        end: 463934,
        audio: false,
      },
      {
        filename: "/engine/save_manager.lua",
        crunched: 0,
        start: 463934,
        end: 467728,
        audio: false,
      },
      {
        filename: "/engine/sound_manager.lua",
        crunched: 0,
        start: 467728,
        end: 474668,
        audio: false,
      },
      {
        filename: "/engine/sprite.lua",
        crunched: 0,
        start: 474668,
        end: 482634,
        audio: false,
      },
      {
        filename: "/engine/string_packer.lua",
        crunched: 0,
        start: 482634,
        end: 485414,
        audio: false,
      },
      {
        filename: "/engine/text.lua",
        crunched: 0,
        start: 485414,
        end: 500370,
        audio: false,
      },
      {
        filename: "/engine/ui.lua",
        crunched: 0,
        start: 500370,
        end: 545667,
        audio: false,
      },
      {
        filename: "/functions/UI_definitions.lua",
        crunched: 0,
        start: 545667,
        end: 897910,
        audio: false,
      },
      {
        filename: "/functions/button_callbacks.lua",
        crunched: 0,
        start: 897910,
        end: 1015405,
        audio: false,
      },
      {
        filename: "/functions/common_events.lua",
        crunched: 0,
        start: 1015405,
        end: 1146063,
        audio: false,
      },
      {
        filename: "/functions/misc_functions.lua",
        crunched: 0,
        start: 1146063,
        end: 1219587,
        audio: false,
      },
      {
        filename: "/functions/state_events.lua",
        crunched: 0,
        start: 1219587,
        end: 1295549,
        audio: false,
      },
      {
        filename: "/functions/test_functions.lua",
        crunched: 0,
        start: 1295549,
        end: 1303698,
        audio: false,
      },
      {
        filename: "/game.lua",
        crunched: 0,
        start: 1303698,
        end: 1540687,
        audio: false,
      },
      {
        filename: "/globals.lua",
        crunched: 0,
        start: 1540687,
        end: 1557387,
        audio: false,
      },
      {
        filename: "/localization/de.lua",
        crunched: 0,
        start: 1557387,
        end: 1712068,
        audio: false,
      },
      {
        filename: "/localization/en-us.lua",
        crunched: 0,
        start: 1712068,
        end: 1858754,
        audio: false,
      },
      {
        filename: "/localization/es_419.lua",
        crunched: 0,
        start: 1858754,
        end: 2012316,
        audio: false,
      },
      {
        filename: "/localization/es_ES.lua",
        crunched: 0,
        start: 2012316,
        end: 2165986,
        audio: false,
      },
      {
        filename: "/localization/fr.lua",
        crunched: 0,
        start: 2165986,
        end: 2323536,
        audio: false,
      },
      {
        filename: "/localization/id.lua",
        crunched: 0,
        start: 2323536,
        end: 2475193,
        audio: false,
      },
      {
        filename: "/localization/it.lua",
        crunched: 0,
        start: 2475193,
        end: 2627059,
        audio: false,
      },
      {
        filename: "/localization/ja.lua",
        crunched: 0,
        start: 2627059,
        end: 2795456,
        audio: false,
      },
      {
        filename: "/localization/ko.lua",
        crunched: 0,
        start: 2795456,
        end: 2955529,
        audio: false,
      },
      {
        filename: "/localization/nl.lua",
        crunched: 0,
        start: 2955529,
        end: 3108300,
        audio: false,
      },
      {
        filename: "/localization/pl.lua",
        crunched: 0,
        start: 3108300,
        end: 3263186,
        audio: false,
      },
      {
        filename: "/localization/pt_BR.lua",
        crunched: 0,
        start: 3263186,
        end: 3416568,
        audio: false,
      },
      {
        filename: "/localization/ru.lua",
        crunched: 0,
        start: 3416568,
        end: 3598439,
        audio: false,
      },
      {
        filename: "/localization/zh_CN.lua",
        crunched: 0,
        start: 3598439,
        end: 3745846,
        audio: false,
      },
      {
        filename: "/localization/zh_TW.lua",
        crunched: 0,
        start: 3745846,
        end: 3892888,
        audio: false,
      },
      {
        filename: "/main.lua",
        crunched: 0,
        start: 3892888,
        end: 3904864,
        audio: false,
      },
      {
        filename: "/resources/fonts/GoNotoCJKCore.ttf",
        crunched: 0,
        start: 3904864,
        end: 22404836,
        audio: false,
      },
      {
        filename: "/resources/fonts/GoNotoCurrent-Bold.ttf",
        crunched: 0,
        start: 22404836,
        end: 36938880,
        audio: false,
      },
      {
        filename: "/resources/fonts/NotoSans-Bold.ttf",
        crunched: 0,
        start: 36938880,
        end: 37521484,
        audio: false,
      },
      {
        filename: "/resources/fonts/NotoSansJP-Bold.ttf",
        crunched: 0,
        start: 37521484,
        end: 43249312,
        audio: false,
      },
      {
        filename: "/resources/fonts/NotoSansKR-Bold.ttf",
        crunched: 0,
        start: 43249312,
        end: 49440136,
        audio: false,
      },
      {
        filename: "/resources/fonts/NotoSansSC-Bold.ttf",
        crunched: 0,
        start: 49440136,
        end: 59990252,
        audio: false,
      },
      {
        filename: "/resources/fonts/NotoSansTC-Bold.ttf",
        crunched: 0,
        start: 59990252,
        end: 67095564,
        audio: false,
      },
      {
        filename: "/resources/fonts/m6x11plus.ttf",
        crunched: 0,
        start: 67095564,
        end: 67130629,
        audio: false,
      },
      {
        filename: "/resources/gamecontrollerdb.txt",
        crunched: 0,
        start: 67130629,
        end: 67528453,
        audio: false,
      },
      {
        filename: "/resources/shaders/CRT.fs",
        crunched: 0,
        start: 67528453,
        end: 67535723,
        audio: false,
      },
      {
        filename: "/resources/shaders/background.fs",
        crunched: 0,
        start: 67535723,
        end: 67538243,
        audio: false,
      },
      {
        filename: "/resources/shaders/booster.fs",
        crunched: 0,
        start: 67538243,
        end: 67543566,
        audio: false,
      },
      {
        filename: "/resources/shaders/debuff.fs",
        crunched: 0,
        start: 67543566,
        end: 67548730,
        audio: false,
      },
      {
        filename: "/resources/shaders/dissolve.fs",
        crunched: 0,
        start: 67548730,
        end: 67552999,
        audio: false,
      },
      {
        filename: "/resources/shaders/flame.fs",
        crunched: 0,
        start: 67552999,
        end: 67555848,
        audio: false,
      },
      {
        filename: "/resources/shaders/flash.fs",
        crunched: 0,
        start: 67555848,
        end: 67556749,
        audio: false,
      },
      {
        filename: "/resources/shaders/foil.fs",
        crunched: 0,
        start: 67556749,
        end: 67562684,
        audio: false,
      },
      {
        filename: "/resources/shaders/gold_seal.fs",
        crunched: 0,
        start: 67562684,
        end: 67563485,
        audio: false,
      },
      {
        filename: "/resources/shaders/holo.fs",
        crunched: 0,
        start: 67563485,
        end: 67569492,
        audio: false,
      },
      {
        filename: "/resources/shaders/hologram.fs",
        crunched: 0,
        start: 67569492,
        end: 67575254,
        audio: false,
      },
      {
        filename: "/resources/shaders/negative.fs",
        crunched: 0,
        start: 67575254,
        end: 67580148,
        audio: false,
      },
      {
        filename: "/resources/shaders/negative_shine.fs",
        crunched: 0,
        start: 67580148,
        end: 67585058,
        audio: false,
      },
      {
        filename: "/resources/shaders/played.fs",
        crunched: 0,
        start: 67585058,
        end: 67589848,
        audio: false,
      },
      {
        filename: "/resources/shaders/polychrome.fs",
        crunched: 0,
        start: 67589848,
        end: 67595674,
        audio: false,
      },
      {
        filename: "/resources/shaders/skew.fs",
        crunched: 0,
        start: 67595674,
        end: 67596345,
        audio: false,
      },
      {
        filename: "/resources/shaders/splash.fs",
        crunched: 0,
        start: 67596345,
        end: 67598952,
        audio: false,
      },
      {
        filename: "/resources/shaders/vortex.fs",
        crunched: 0,
        start: 67598952,
        end: 67599763,
        audio: false,
      },
      {
        filename: "/resources/shaders/voucher.fs",
        crunched: 0,
        start: 67599763,
        end: 67604592,
        audio: false,
      },
      {
        filename: "/resources/sounds/ambientFire1.ogg",
        crunched: 0,
        start: 67604592,
        end: 68082923,
        audio: true,
      },
      {
        filename: "/resources/sounds/ambientFire2.ogg",
        crunched: 0,
        start: 68082923,
        end: 68591420,
        audio: true,
      },
      {
        filename: "/resources/sounds/ambientFire3.ogg",
        crunched: 0,
        start: 68591420,
        end: 69094977,
        audio: true,
      },
      {
        filename: "/resources/sounds/ambientOrgan1.ogg",
        crunched: 0,
        start: 69094977,
        end: 69475930,
        audio: true,
      },
      {
        filename: "/resources/sounds/button.ogg",
        crunched: 0,
        start: 69475930,
        end: 69484063,
        audio: true,
      },
      {
        filename: "/resources/sounds/cancel.ogg",
        crunched: 0,
        start: 69484063,
        end: 69494143,
        audio: true,
      },
      {
        filename: "/resources/sounds/card1.ogg",
        crunched: 0,
        start: 69494143,
        end: 69508081,
        audio: true,
      },
      {
        filename: "/resources/sounds/card3.ogg",
        crunched: 0,
        start: 69508081,
        end: 69519953,
        audio: true,
      },
      {
        filename: "/resources/sounds/cardFan2.ogg",
        crunched: 0,
        start: 69519953,
        end: 69536422,
        audio: true,
      },
      {
        filename: "/resources/sounds/cardSlide1.ogg",
        crunched: 0,
        start: 69536422,
        end: 69547350,
        audio: true,
      },
      {
        filename: "/resources/sounds/cardSlide2.ogg",
        crunched: 0,
        start: 69547350,
        end: 69557233,
        audio: true,
      },
      {
        filename: "/resources/sounds/chips1.ogg",
        crunched: 0,
        start: 69557233,
        end: 69566217,
        audio: true,
      },
      {
        filename: "/resources/sounds/chips2.ogg",
        crunched: 0,
        start: 69566217,
        end: 69578334,
        audio: true,
      },
      {
        filename: "/resources/sounds/coin1.ogg",
        crunched: 0,
        start: 69578334,
        end: 69589643,
        audio: true,
      },
      {
        filename: "/resources/sounds/coin2.ogg",
        crunched: 0,
        start: 69589643,
        end: 69599369,
        audio: true,
      },
      {
        filename: "/resources/sounds/coin3.ogg",
        crunched: 0,
        start: 69599369,
        end: 69611032,
        audio: true,
      },
      {
        filename: "/resources/sounds/coin4.ogg",
        crunched: 0,
        start: 69611032,
        end: 69621557,
        audio: true,
      },
      {
        filename: "/resources/sounds/coin5.ogg",
        crunched: 0,
        start: 69621557,
        end: 69634659,
        audio: true,
      },
      {
        filename: "/resources/sounds/coin6.ogg",
        crunched: 0,
        start: 69634659,
        end: 69652710,
        audio: true,
      },
      {
        filename: "/resources/sounds/coin7.ogg",
        crunched: 0,
        start: 69652710,
        end: 69664025,
        audio: true,
      },
      {
        filename: "/resources/sounds/crumple1.ogg",
        crunched: 0,
        start: 69664025,
        end: 69678209,
        audio: true,
      },
      {
        filename: "/resources/sounds/crumple2.ogg",
        crunched: 0,
        start: 69678209,
        end: 69692545,
        audio: true,
      },
      {
        filename: "/resources/sounds/crumple3.ogg",
        crunched: 0,
        start: 69692545,
        end: 69705829,
        audio: true,
      },
      {
        filename: "/resources/sounds/crumple4.ogg",
        crunched: 0,
        start: 69705829,
        end: 69718961,
        audio: true,
      },
      {
        filename: "/resources/sounds/crumple5.ogg",
        crunched: 0,
        start: 69718961,
        end: 69732767,
        audio: true,
      },
      {
        filename: "/resources/sounds/crumpleLong1.ogg",
        crunched: 0,
        start: 69732767,
        end: 69783905,
        audio: true,
      },
      {
        filename: "/resources/sounds/crumpleLong2.ogg",
        crunched: 0,
        start: 69783905,
        end: 69838647,
        audio: true,
      },
      {
        filename: "/resources/sounds/explosion1.ogg",
        crunched: 0,
        start: 69838647,
        end: 69887073,
        audio: true,
      },
      {
        filename: "/resources/sounds/explosion_buildup1.ogg",
        crunched: 0,
        start: 69887073,
        end: 69918924,
        audio: true,
      },
      {
        filename: "/resources/sounds/explosion_release1.ogg",
        crunched: 0,
        start: 69918924,
        end: 69950922,
        audio: true,
      },
      {
        filename: "/resources/sounds/foil1.ogg",
        crunched: 0,
        start: 69950922,
        end: 69959688,
        audio: true,
      },
      {
        filename: "/resources/sounds/foil2.ogg",
        crunched: 0,
        start: 69959688,
        end: 69969230,
        audio: true,
      },
      {
        filename: "/resources/sounds/generic1.ogg",
        crunched: 0,
        start: 69969230,
        end: 69976365,
        audio: true,
      },
      {
        filename: "/resources/sounds/glass1.ogg",
        crunched: 0,
        start: 69976365,
        end: 69993319,
        audio: true,
      },
      {
        filename: "/resources/sounds/glass2.ogg",
        crunched: 0,
        start: 69993319,
        end: 70010116,
        audio: true,
      },
      {
        filename: "/resources/sounds/glass3.ogg",
        crunched: 0,
        start: 70010116,
        end: 70026688,
        audio: true,
      },
      {
        filename: "/resources/sounds/glass4.ogg",
        crunched: 0,
        start: 70026688,
        end: 70044192,
        audio: true,
      },
      {
        filename: "/resources/sounds/glass5.ogg",
        crunched: 0,
        start: 70044192,
        end: 70061327,
        audio: true,
      },
      {
        filename: "/resources/sounds/glass6.ogg",
        crunched: 0,
        start: 70061327,
        end: 70079372,
        audio: true,
      },
      {
        filename: "/resources/sounds/gold_seal.ogg",
        crunched: 0,
        start: 70079372,
        end: 70092656,
        audio: true,
      },
      {
        filename: "/resources/sounds/gong.ogg",
        crunched: 0,
        start: 70092656,
        end: 70110801,
        audio: true,
      },
      {
        filename: "/resources/sounds/highlight1.ogg",
        crunched: 0,
        start: 70110801,
        end: 70117988,
        audio: true,
      },
      {
        filename: "/resources/sounds/highlight2.ogg",
        crunched: 0,
        start: 70117988,
        end: 70131372,
        audio: true,
      },
      {
        filename: "/resources/sounds/holo1.ogg",
        crunched: 0,
        start: 70131372,
        end: 70143927,
        audio: true,
      },
      {
        filename: "/resources/sounds/introPad1.ogg",
        crunched: 0,
        start: 70143927,
        end: 70477945,
        audio: true,
      },
      {
        filename: "/resources/sounds/magic_crumple.ogg",
        crunched: 0,
        start: 70477945,
        end: 70564074,
        audio: true,
      },
      {
        filename: "/resources/sounds/magic_crumple2.ogg",
        crunched: 0,
        start: 70564074,
        end: 70599404,
        audio: true,
      },
      {
        filename: "/resources/sounds/magic_crumple3.ogg",
        crunched: 0,
        start: 70599404,
        end: 70623834,
        audio: true,
      },
      {
        filename: "/resources/sounds/multhit1.ogg",
        crunched: 0,
        start: 70623834,
        end: 70635916,
        audio: true,
      },
      {
        filename: "/resources/sounds/multhit2.ogg",
        crunched: 0,
        start: 70635916,
        end: 70650868,
        audio: true,
      },
      {
        filename: "/resources/sounds/music1.ogg",
        crunched: 0,
        start: 70650868,
        end: 73589610,
        audio: true,
      },
      {
        filename: "/resources/sounds/music2.ogg",
        crunched: 0,
        start: 73589610,
        end: 76204879,
        audio: true,
      },
      {
        filename: "/resources/sounds/music3.ogg",
        crunched: 0,
        start: 76204879,
        end: 78715937,
        audio: true,
      },
      {
        filename: "/resources/sounds/music4.ogg",
        crunched: 0,
        start: 78715937,
        end: 81524334,
        audio: true,
      },
      {
        filename: "/resources/sounds/music5.ogg",
        crunched: 0,
        start: 81524334,
        end: 84370162,
        audio: true,
      },
      {
        filename: "/resources/sounds/negative.ogg",
        crunched: 0,
        start: 84370162,
        end: 84383360,
        audio: true,
      },
      {
        filename: "/resources/sounds/other1.ogg",
        crunched: 0,
        start: 84383360,
        end: 84395508,
        audio: true,
      },
      {
        filename: "/resources/sounds/paper1.ogg",
        crunched: 0,
        start: 84395508,
        end: 84400780,
        audio: true,
      },
      {
        filename: "/resources/sounds/polychrome1.ogg",
        crunched: 0,
        start: 84400780,
        end: 84430801,
        audio: true,
      },
      {
        filename: "/resources/sounds/slice1.ogg",
        crunched: 0,
        start: 84430801,
        end: 84439298,
        audio: true,
      },
      {
        filename: "/resources/sounds/splash_buildup.ogg",
        crunched: 0,
        start: 84439298,
        end: 84778857,
        audio: true,
      },
      {
        filename: "/resources/sounds/tarot1.ogg",
        crunched: 0,
        start: 84778857,
        end: 84787978,
        audio: true,
      },
      {
        filename: "/resources/sounds/tarot2.ogg",
        crunched: 0,
        start: 84787978,
        end: 84798800,
        audio: true,
      },
      {
        filename: "/resources/sounds/timpani.ogg",
        crunched: 0,
        start: 84798800,
        end: 84812991,
        audio: true,
      },
      {
        filename: "/resources/sounds/voice1.ogg",
        crunched: 0,
        start: 84812991,
        end: 84820075,
        audio: true,
      },
      {
        filename: "/resources/sounds/voice10.ogg",
        crunched: 0,
        start: 84820075,
        end: 84827166,
        audio: true,
      },
      {
        filename: "/resources/sounds/voice11.ogg",
        crunched: 0,
        start: 84827166,
        end: 84834155,
        audio: true,
      },
      {
        filename: "/resources/sounds/voice2.ogg",
        crunched: 0,
        start: 84834155,
        end: 84841175,
        audio: true,
      },
      {
        filename: "/resources/sounds/voice3.ogg",
        crunched: 0,
        start: 84841175,
        end: 84848274,
        audio: true,
      },
      {
        filename: "/resources/sounds/voice4.ogg",
        crunched: 0,
        start: 84848274,
        end: 84855637,
        audio: true,
      },
      {
        filename: "/resources/sounds/voice5.ogg",
        crunched: 0,
        start: 84855637,
        end: 84862832,
        audio: true,
      },
      {
        filename: "/resources/sounds/voice6.ogg",
        crunched: 0,
        start: 84862832,
        end: 84869951,
        audio: true,
      },
      {
        filename: "/resources/sounds/voice7.ogg",
        crunched: 0,
        start: 84869951,
        end: 84877012,
        audio: true,
      },
      {
        filename: "/resources/sounds/voice8.ogg",
        crunched: 0,
        start: 84877012,
        end: 84884176,
        audio: true,
      },
      {
        filename: "/resources/sounds/voice9.ogg",
        crunched: 0,
        start: 84884176,
        end: 84891342,
        audio: true,
      },
      {
        filename: "/resources/sounds/whoosh.ogg",
        crunched: 0,
        start: 84891342,
        end: 84901254,
        audio: true,
      },
      {
        filename: "/resources/sounds/whoosh1.ogg",
        crunched: 0,
        start: 84901254,
        end: 84914156,
        audio: true,
      },
      {
        filename: "/resources/sounds/whoosh2.ogg",
        crunched: 0,
        start: 84914156,
        end: 84927004,
        audio: true,
      },
      {
        filename: "/resources/sounds/whoosh_long.ogg",
        crunched: 0,
        start: 84927004,
        end: 85041185,
        audio: true,
      },
      {
        filename: "/resources/sounds/win.ogg",
        crunched: 0,
        start: 85041185,
        end: 85077751,
        audio: true,
      },
      {
        filename: "/resources/textures/1x/8BitDeck.png",
        crunched: 0,
        start: 85077751,
        end: 85138890,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/8BitDeck_opt2.png",
        crunched: 0,
        start: 85138890,
        end: 85211425,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/BlindChips.png",
        crunched: 0,
        start: 85211425,
        end: 85391300,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/Enhancers.png",
        crunched: 0,
        start: 85391300,
        end: 85470651,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/Jokers.png",
        crunched: 0,
        start: 85470651,
        end: 86135902,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/ShopSignAnimation.png",
        crunched: 0,
        start: 86135902,
        end: 86150058,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/Tarots.png",
        crunched: 0,
        start: 86150058,
        end: 86281730,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/Vouchers.png",
        crunched: 0,
        start: 86281730,
        end: 86375474,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/balatro.png",
        crunched: 0,
        start: 86375474,
        end: 86419012,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/balatro_alt.png",
        crunched: 0,
        start: 86419012,
        end: 86453832,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/boosters.png",
        crunched: 0,
        start: 86453832,
        end: 86653629,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/chips.png",
        crunched: 0,
        start: 86653629,
        end: 86660868,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_AC_1.png",
        crunched: 0,
        start: 86660868,
        end: 86669696,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_AC_2.png",
        crunched: 0,
        start: 86669696,
        end: 86678522,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_AU_1.png",
        crunched: 0,
        start: 86678522,
        end: 86685881,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_AU_2.png",
        crunched: 0,
        start: 86685881,
        end: 86695019,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_BUG_1.png",
        crunched: 0,
        start: 86695019,
        end: 86705351,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_BUG_2.png",
        crunched: 0,
        start: 86705351,
        end: 86716916,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_C7_1.png",
        crunched: 0,
        start: 86716916,
        end: 86726218,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_C7_2.png",
        crunched: 0,
        start: 86726218,
        end: 86735496,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_CL_1.png",
        crunched: 0,
        start: 86735496,
        end: 86744816,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_CL_2.png",
        crunched: 0,
        start: 86744816,
        end: 86753604,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_CR_1.png",
        crunched: 0,
        start: 86753604,
        end: 86762338,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_CR_2.png",
        crunched: 0,
        start: 86762338,
        end: 86771747,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_CYP_1.png",
        crunched: 0,
        start: 86771747,
        end: 86780506,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_CYP_2.png",
        crunched: 0,
        start: 86780506,
        end: 86789283,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_D2_1.png",
        crunched: 0,
        start: 86789283,
        end: 86798012,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_D2_2.png",
        crunched: 0,
        start: 86798012,
        end: 86806796,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_DBD_1.png",
        crunched: 0,
        start: 86806796,
        end: 86815922,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_DBD_2.png",
        crunched: 0,
        start: 86815922,
        end: 86825294,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_DS_1.png",
        crunched: 0,
        start: 86825294,
        end: 86833189,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_DS_2.png",
        crunched: 0,
        start: 86833189,
        end: 86841109,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_DTD_1.png",
        crunched: 0,
        start: 86841109,
        end: 86849139,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_DTD_2.png",
        crunched: 0,
        start: 86849139,
        end: 86857271,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_EG_1.png",
        crunched: 0,
        start: 86857271,
        end: 86863114,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_EG_2.png",
        crunched: 0,
        start: 86863114,
        end: 86869204,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_FO_1.png",
        crunched: 0,
        start: 86869204,
        end: 86878530,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_FO_2.png",
        crunched: 0,
        start: 86878530,
        end: 86888171,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_PC_1.png",
        crunched: 0,
        start: 86888171,
        end: 86896323,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_PC_2.png",
        crunched: 0,
        start: 86896323,
        end: 86904795,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_R_1.png",
        crunched: 0,
        start: 86904795,
        end: 86916162,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_R_2.png",
        crunched: 0,
        start: 86916162,
        end: 86928148,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_SK_1.png",
        crunched: 0,
        start: 86928148,
        end: 86938613,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_SK_2.png",
        crunched: 0,
        start: 86938613,
        end: 86948960,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_STP_1.png",
        crunched: 0,
        start: 86948960,
        end: 86957565,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_STP_2.png",
        crunched: 0,
        start: 86957565,
        end: 86966174,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_STS_1.png",
        crunched: 0,
        start: 86966174,
        end: 86975633,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_STS_2.png",
        crunched: 0,
        start: 86975633,
        end: 86985804,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_SV_1.png",
        crunched: 0,
        start: 86985804,
        end: 86995418,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_SV_2.png",
        crunched: 0,
        start: 86995418,
        end: 87005665,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_TBoI_1.png",
        crunched: 0,
        start: 87005665,
        end: 87013743,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_TBoI_2.png",
        crunched: 0,
        start: 87013743,
        end: 87021482,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_TW_1.png",
        crunched: 0,
        start: 87021482,
        end: 87030691,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_TW_2.png",
        crunched: 0,
        start: 87030691,
        end: 87039776,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_VS_1.png",
        crunched: 0,
        start: 87039776,
        end: 87047238,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_VS_2.png",
        crunched: 0,
        start: 87047238,
        end: 87056390,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_WF_1.png",
        crunched: 0,
        start: 87056390,
        end: 87064998,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_WF_2.png",
        crunched: 0,
        start: 87064998,
        end: 87075146,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_XR_1.png",
        crunched: 0,
        start: 87075146,
        end: 87084955,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_XR_2.png",
        crunched: 0,
        start: 87084955,
        end: 87094695,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/gamepad_ui.png",
        crunched: 0,
        start: 87094695,
        end: 87135812,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/icons.png",
        crunched: 0,
        start: 87135812,
        end: 87149324,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/localthunk-logo.png",
        crunched: 0,
        start: 87149324,
        end: 87307144,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/playstack-logo.png",
        crunched: 0,
        start: 87307144,
        end: 87480931,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/stickers.png",
        crunched: 0,
        start: 87480931,
        end: 87490406,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/tags.png",
        crunched: 0,
        start: 87490406,
        end: 87501199,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/ui_assets.png",
        crunched: 0,
        start: 87501199,
        end: 87502794,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/ui_assets_opt2.png",
        crunched: 0,
        start: 87502794,
        end: 87504374,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/8BitDeck.png",
        crunched: 0,
        start: 87504374,
        end: 87664512,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/8BitDeck_opt2.png",
        crunched: 0,
        start: 87664512,
        end: 87834173,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/BlindChips.png",
        crunched: 0,
        start: 87834173,
        end: 88337339,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/Enhancers.png",
        crunched: 0,
        start: 88337339,
        end: 88484381,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/Jokers.png",
        crunched: 0,
        start: 88484381,
        end: 89875495,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/ShopSignAnimation.png",
        crunched: 0,
        start: 89875495,
        end: 89911314,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/Tarots.png",
        crunched: 0,
        start: 89911314,
        end: 90196621,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/Vouchers.png",
        crunched: 0,
        start: 90196621,
        end: 90412625,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/balatro.png",
        crunched: 0,
        start: 90412625,
        end: 90490440,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/balatro_alt.png",
        crunched: 0,
        start: 90490440,
        end: 90557346,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/boosters.png",
        crunched: 0,
        start: 90557346,
        end: 90892545,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/chips.png",
        crunched: 0,
        start: 90892545,
        end: 90906211,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_AC_1.png",
        crunched: 0,
        start: 90906211,
        end: 90923526,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_AC_2.png",
        crunched: 0,
        start: 90923526,
        end: 90940878,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_AU_1.png",
        crunched: 0,
        start: 90940878,
        end: 90956570,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_AU_2.png",
        crunched: 0,
        start: 90956570,
        end: 90973727,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_BUG_1.png",
        crunched: 0,
        start: 90973727,
        end: 90992701,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_BUG_2.png",
        crunched: 0,
        start: 90992701,
        end: 91012862,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_C7_1.png",
        crunched: 0,
        start: 91012862,
        end: 91030311,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_C7_2.png",
        crunched: 0,
        start: 91030311,
        end: 91048049,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_CL_1.png",
        crunched: 0,
        start: 91048049,
        end: 91065969,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_CL_2.png",
        crunched: 0,
        start: 91065969,
        end: 91083000,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_CR_1.png",
        crunched: 0,
        start: 91083000,
        end: 91099857,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_CR_2.png",
        crunched: 0,
        start: 91099857,
        end: 91117308,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_CYP_1.png",
        crunched: 0,
        start: 91117308,
        end: 91135214,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_CYP_2.png",
        crunched: 0,
        start: 91135214,
        end: 91153063,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_D2_1.png",
        crunched: 0,
        start: 91153063,
        end: 91169967,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_D2_2.png",
        crunched: 0,
        start: 91169967,
        end: 91186925,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_DBD_1.png",
        crunched: 0,
        start: 91186925,
        end: 91204526,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_DBD_2.png",
        crunched: 0,
        start: 91204526,
        end: 91222332,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_DS_1.png",
        crunched: 0,
        start: 91222332,
        end: 91238947,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_DS_2.png",
        crunched: 0,
        start: 91238947,
        end: 91255589,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_DTD_1.png",
        crunched: 0,
        start: 91255589,
        end: 91271204,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_DTD_2.png",
        crunched: 0,
        start: 91271204,
        end: 91286976,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_EG_1.png",
        crunched: 0,
        start: 91286976,
        end: 91300467,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_EG_2.png",
        crunched: 0,
        start: 91300467,
        end: 91314305,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_FO_1.png",
        crunched: 0,
        start: 91314305,
        end: 91332204,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_FO_2.png",
        crunched: 0,
        start: 91332204,
        end: 91350542,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_PC_1.png",
        crunched: 0,
        start: 91350542,
        end: 91367562,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_PC_2.png",
        crunched: 0,
        start: 91367562,
        end: 91384605,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_R_1.png",
        crunched: 0,
        start: 91384605,
        end: 91405213,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_R_2.png",
        crunched: 0,
        start: 91405213,
        end: 91427025,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_SK_1.png",
        crunched: 0,
        start: 91427025,
        end: 91446639,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_SK_2.png",
        crunched: 0,
        start: 91446639,
        end: 91465309,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_STP_1.png",
        crunched: 0,
        start: 91465309,
        end: 91482268,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_STP_2.png",
        crunched: 0,
        start: 91482268,
        end: 91499265,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_STS_1.png",
        crunched: 0,
        start: 91499265,
        end: 91517319,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_STS_2.png",
        crunched: 0,
        start: 91517319,
        end: 91536607,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_SV_1.png",
        crunched: 0,
        start: 91536607,
        end: 91554239,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_SV_2.png",
        crunched: 0,
        start: 91554239,
        end: 91572511,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_TBoI_1.png",
        crunched: 0,
        start: 91572511,
        end: 91588917,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_TBoI_2.png",
        crunched: 0,
        start: 91588917,
        end: 91605301,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_TW_1.png",
        crunched: 0,
        start: 91605301,
        end: 91622513,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_TW_2.png",
        crunched: 0,
        start: 91622513,
        end: 91639705,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_VS_1.png",
        crunched: 0,
        start: 91639705,
        end: 91655244,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_VS_2.png",
        crunched: 0,
        start: 91655244,
        end: 91672466,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_WF_1.png",
        crunched: 0,
        start: 91672466,
        end: 91690001,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_WF_2.png",
        crunched: 0,
        start: 91690001,
        end: 91708944,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_XR_1.png",
        crunched: 0,
        start: 91708944,
        end: 91727582,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_XR_2.png",
        crunched: 0,
        start: 91727582,
        end: 91745300,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/gamepad_ui.png",
        crunched: 0,
        start: 91745300,
        end: 91863119,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/icons.png",
        crunched: 0,
        start: 91863119,
        end: 91895392,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/localthunk-logo.png",
        crunched: 0,
        start: 91895392,
        end: 92396142,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/playstack-logo.png",
        crunched: 0,
        start: 92396142,
        end: 92854726,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/stickers.png",
        crunched: 0,
        start: 92854726,
        end: 92882684,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/tags.png",
        crunched: 0,
        start: 92882684,
        end: 92903157,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/ui_assets.png",
        crunched: 0,
        start: 92903157,
        end: 92906592,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/ui_assets_opt2.png",
        crunched: 0,
        start: 92906592,
        end: 92910027,
        audio: false,
      },
      {
        filename: "/resources/textures/README.txt",
        crunched: 0,
        start: 92910027,
        end: 92910456,
        audio: false,
      },
      {
        filename: "/tag.lua",
        crunched: 0,
        start: 92910456,
        end: 92935595,
        audio: false,
      },
      {
        filename: "/version.jkr",
        crunched: 0,
        start: 92935595,
        end: 92935638,
        audio: false,
      },
    ],
  });
})();
