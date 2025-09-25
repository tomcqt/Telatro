var Module;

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
    var REMOTE_PACKAGE_NAME =
      typeof Module["locateFile"] === "function"
        ? Module["locateFile"](REMOTE_PACKAGE_BASE)
        : (Module["filePackagePrefixURL"] || "") + REMOTE_PACKAGE_BASE;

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
            if (useCached) {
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
    package_uuid: "a23a22b9-2014-4663-a280-12b169bd7023",
    remote_package_size: 92935654,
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
        end: 474656,
        audio: false,
      },
      {
        filename: "/engine/sprite.lua",
        crunched: 0,
        start: 474656,
        end: 482622,
        audio: false,
      },
      {
        filename: "/engine/string_packer.lua",
        crunched: 0,
        start: 482622,
        end: 485402,
        audio: false,
      },
      {
        filename: "/engine/text.lua",
        crunched: 0,
        start: 485402,
        end: 500358,
        audio: false,
      },
      {
        filename: "/engine/ui.lua",
        crunched: 0,
        start: 500358,
        end: 545655,
        audio: false,
      },
      {
        filename: "/functions/UI_definitions.lua",
        crunched: 0,
        start: 545655,
        end: 897898,
        audio: false,
      },
      {
        filename: "/functions/button_callbacks.lua",
        crunched: 0,
        start: 897898,
        end: 1015393,
        audio: false,
      },
      {
        filename: "/functions/common_events.lua",
        crunched: 0,
        start: 1015393,
        end: 1146051,
        audio: false,
      },
      {
        filename: "/functions/misc_functions.lua",
        crunched: 0,
        start: 1146051,
        end: 1219566,
        audio: false,
      },
      {
        filename: "/functions/state_events.lua",
        crunched: 0,
        start: 1219566,
        end: 1295528,
        audio: false,
      },
      {
        filename: "/functions/test_functions.lua",
        crunched: 0,
        start: 1295528,
        end: 1303677,
        audio: false,
      },
      {
        filename: "/game.lua",
        crunched: 0,
        start: 1303677,
        end: 1540666,
        audio: false,
      },
      {
        filename: "/globals.lua",
        crunched: 0,
        start: 1540666,
        end: 1557366,
        audio: false,
      },
      {
        filename: "/localization/de.lua",
        crunched: 0,
        start: 1557366,
        end: 1712047,
        audio: false,
      },
      {
        filename: "/localization/en-us.lua",
        crunched: 0,
        start: 1712047,
        end: 1858733,
        audio: false,
      },
      {
        filename: "/localization/es_419.lua",
        crunched: 0,
        start: 1858733,
        end: 2012295,
        audio: false,
      },
      {
        filename: "/localization/es_ES.lua",
        crunched: 0,
        start: 2012295,
        end: 2165965,
        audio: false,
      },
      {
        filename: "/localization/fr.lua",
        crunched: 0,
        start: 2165965,
        end: 2323515,
        audio: false,
      },
      {
        filename: "/localization/id.lua",
        crunched: 0,
        start: 2323515,
        end: 2475172,
        audio: false,
      },
      {
        filename: "/localization/it.lua",
        crunched: 0,
        start: 2475172,
        end: 2627038,
        audio: false,
      },
      {
        filename: "/localization/ja.lua",
        crunched: 0,
        start: 2627038,
        end: 2795435,
        audio: false,
      },
      {
        filename: "/localization/ko.lua",
        crunched: 0,
        start: 2795435,
        end: 2955508,
        audio: false,
      },
      {
        filename: "/localization/nl.lua",
        crunched: 0,
        start: 2955508,
        end: 3108279,
        audio: false,
      },
      {
        filename: "/localization/pl.lua",
        crunched: 0,
        start: 3108279,
        end: 3263165,
        audio: false,
      },
      {
        filename: "/localization/pt_BR.lua",
        crunched: 0,
        start: 3263165,
        end: 3416547,
        audio: false,
      },
      {
        filename: "/localization/ru.lua",
        crunched: 0,
        start: 3416547,
        end: 3598418,
        audio: false,
      },
      {
        filename: "/localization/zh_CN.lua",
        crunched: 0,
        start: 3598418,
        end: 3745825,
        audio: false,
      },
      {
        filename: "/localization/zh_TW.lua",
        crunched: 0,
        start: 3745825,
        end: 3892867,
        audio: false,
      },
      {
        filename: "/main.lua",
        crunched: 0,
        start: 3892867,
        end: 3904880,
        audio: false,
      },
      {
        filename: "/resources/fonts/GoNotoCJKCore.ttf",
        crunched: 0,
        start: 3904880,
        end: 22404852,
        audio: false,
      },
      {
        filename: "/resources/fonts/GoNotoCurrent-Bold.ttf",
        crunched: 0,
        start: 22404852,
        end: 36938896,
        audio: false,
      },
      {
        filename: "/resources/fonts/NotoSans-Bold.ttf",
        crunched: 0,
        start: 36938896,
        end: 37521500,
        audio: false,
      },
      {
        filename: "/resources/fonts/NotoSansJP-Bold.ttf",
        crunched: 0,
        start: 37521500,
        end: 43249328,
        audio: false,
      },
      {
        filename: "/resources/fonts/NotoSansKR-Bold.ttf",
        crunched: 0,
        start: 43249328,
        end: 49440152,
        audio: false,
      },
      {
        filename: "/resources/fonts/NotoSansSC-Bold.ttf",
        crunched: 0,
        start: 49440152,
        end: 59990268,
        audio: false,
      },
      {
        filename: "/resources/fonts/NotoSansTC-Bold.ttf",
        crunched: 0,
        start: 59990268,
        end: 67095580,
        audio: false,
      },
      {
        filename: "/resources/fonts/m6x11plus.ttf",
        crunched: 0,
        start: 67095580,
        end: 67130645,
        audio: false,
      },
      {
        filename: "/resources/gamecontrollerdb.txt",
        crunched: 0,
        start: 67130645,
        end: 67528469,
        audio: false,
      },
      {
        filename: "/resources/shaders/CRT.fs",
        crunched: 0,
        start: 67528469,
        end: 67535739,
        audio: false,
      },
      {
        filename: "/resources/shaders/background.fs",
        crunched: 0,
        start: 67535739,
        end: 67538259,
        audio: false,
      },
      {
        filename: "/resources/shaders/booster.fs",
        crunched: 0,
        start: 67538259,
        end: 67543582,
        audio: false,
      },
      {
        filename: "/resources/shaders/debuff.fs",
        crunched: 0,
        start: 67543582,
        end: 67548746,
        audio: false,
      },
      {
        filename: "/resources/shaders/dissolve.fs",
        crunched: 0,
        start: 67548746,
        end: 67553015,
        audio: false,
      },
      {
        filename: "/resources/shaders/flame.fs",
        crunched: 0,
        start: 67553015,
        end: 67555864,
        audio: false,
      },
      {
        filename: "/resources/shaders/flash.fs",
        crunched: 0,
        start: 67555864,
        end: 67556765,
        audio: false,
      },
      {
        filename: "/resources/shaders/foil.fs",
        crunched: 0,
        start: 67556765,
        end: 67562700,
        audio: false,
      },
      {
        filename: "/resources/shaders/gold_seal.fs",
        crunched: 0,
        start: 67562700,
        end: 67563501,
        audio: false,
      },
      {
        filename: "/resources/shaders/holo.fs",
        crunched: 0,
        start: 67563501,
        end: 67569508,
        audio: false,
      },
      {
        filename: "/resources/shaders/hologram.fs",
        crunched: 0,
        start: 67569508,
        end: 67575270,
        audio: false,
      },
      {
        filename: "/resources/shaders/negative.fs",
        crunched: 0,
        start: 67575270,
        end: 67580164,
        audio: false,
      },
      {
        filename: "/resources/shaders/negative_shine.fs",
        crunched: 0,
        start: 67580164,
        end: 67585074,
        audio: false,
      },
      {
        filename: "/resources/shaders/played.fs",
        crunched: 0,
        start: 67585074,
        end: 67589864,
        audio: false,
      },
      {
        filename: "/resources/shaders/polychrome.fs",
        crunched: 0,
        start: 67589864,
        end: 67595690,
        audio: false,
      },
      {
        filename: "/resources/shaders/skew.fs",
        crunched: 0,
        start: 67595690,
        end: 67596361,
        audio: false,
      },
      {
        filename: "/resources/shaders/splash.fs",
        crunched: 0,
        start: 67596361,
        end: 67598968,
        audio: false,
      },
      {
        filename: "/resources/shaders/vortex.fs",
        crunched: 0,
        start: 67598968,
        end: 67599779,
        audio: false,
      },
      {
        filename: "/resources/shaders/voucher.fs",
        crunched: 0,
        start: 67599779,
        end: 67604608,
        audio: false,
      },
      {
        filename: "/resources/sounds/ambientFire1.ogg",
        crunched: 0,
        start: 67604608,
        end: 68082939,
        audio: true,
      },
      {
        filename: "/resources/sounds/ambientFire2.ogg",
        crunched: 0,
        start: 68082939,
        end: 68591436,
        audio: true,
      },
      {
        filename: "/resources/sounds/ambientFire3.ogg",
        crunched: 0,
        start: 68591436,
        end: 69094993,
        audio: true,
      },
      {
        filename: "/resources/sounds/ambientOrgan1.ogg",
        crunched: 0,
        start: 69094993,
        end: 69475946,
        audio: true,
      },
      {
        filename: "/resources/sounds/button.ogg",
        crunched: 0,
        start: 69475946,
        end: 69484079,
        audio: true,
      },
      {
        filename: "/resources/sounds/cancel.ogg",
        crunched: 0,
        start: 69484079,
        end: 69494159,
        audio: true,
      },
      {
        filename: "/resources/sounds/card1.ogg",
        crunched: 0,
        start: 69494159,
        end: 69508097,
        audio: true,
      },
      {
        filename: "/resources/sounds/card3.ogg",
        crunched: 0,
        start: 69508097,
        end: 69519969,
        audio: true,
      },
      {
        filename: "/resources/sounds/cardFan2.ogg",
        crunched: 0,
        start: 69519969,
        end: 69536438,
        audio: true,
      },
      {
        filename: "/resources/sounds/cardSlide1.ogg",
        crunched: 0,
        start: 69536438,
        end: 69547366,
        audio: true,
      },
      {
        filename: "/resources/sounds/cardSlide2.ogg",
        crunched: 0,
        start: 69547366,
        end: 69557249,
        audio: true,
      },
      {
        filename: "/resources/sounds/chips1.ogg",
        crunched: 0,
        start: 69557249,
        end: 69566233,
        audio: true,
      },
      {
        filename: "/resources/sounds/chips2.ogg",
        crunched: 0,
        start: 69566233,
        end: 69578350,
        audio: true,
      },
      {
        filename: "/resources/sounds/coin1.ogg",
        crunched: 0,
        start: 69578350,
        end: 69589659,
        audio: true,
      },
      {
        filename: "/resources/sounds/coin2.ogg",
        crunched: 0,
        start: 69589659,
        end: 69599385,
        audio: true,
      },
      {
        filename: "/resources/sounds/coin3.ogg",
        crunched: 0,
        start: 69599385,
        end: 69611048,
        audio: true,
      },
      {
        filename: "/resources/sounds/coin4.ogg",
        crunched: 0,
        start: 69611048,
        end: 69621573,
        audio: true,
      },
      {
        filename: "/resources/sounds/coin5.ogg",
        crunched: 0,
        start: 69621573,
        end: 69634675,
        audio: true,
      },
      {
        filename: "/resources/sounds/coin6.ogg",
        crunched: 0,
        start: 69634675,
        end: 69652726,
        audio: true,
      },
      {
        filename: "/resources/sounds/coin7.ogg",
        crunched: 0,
        start: 69652726,
        end: 69664041,
        audio: true,
      },
      {
        filename: "/resources/sounds/crumple1.ogg",
        crunched: 0,
        start: 69664041,
        end: 69678225,
        audio: true,
      },
      {
        filename: "/resources/sounds/crumple2.ogg",
        crunched: 0,
        start: 69678225,
        end: 69692561,
        audio: true,
      },
      {
        filename: "/resources/sounds/crumple3.ogg",
        crunched: 0,
        start: 69692561,
        end: 69705845,
        audio: true,
      },
      {
        filename: "/resources/sounds/crumple4.ogg",
        crunched: 0,
        start: 69705845,
        end: 69718977,
        audio: true,
      },
      {
        filename: "/resources/sounds/crumple5.ogg",
        crunched: 0,
        start: 69718977,
        end: 69732783,
        audio: true,
      },
      {
        filename: "/resources/sounds/crumpleLong1.ogg",
        crunched: 0,
        start: 69732783,
        end: 69783921,
        audio: true,
      },
      {
        filename: "/resources/sounds/crumpleLong2.ogg",
        crunched: 0,
        start: 69783921,
        end: 69838663,
        audio: true,
      },
      {
        filename: "/resources/sounds/explosion1.ogg",
        crunched: 0,
        start: 69838663,
        end: 69887089,
        audio: true,
      },
      {
        filename: "/resources/sounds/explosion_buildup1.ogg",
        crunched: 0,
        start: 69887089,
        end: 69918940,
        audio: true,
      },
      {
        filename: "/resources/sounds/explosion_release1.ogg",
        crunched: 0,
        start: 69918940,
        end: 69950938,
        audio: true,
      },
      {
        filename: "/resources/sounds/foil1.ogg",
        crunched: 0,
        start: 69950938,
        end: 69959704,
        audio: true,
      },
      {
        filename: "/resources/sounds/foil2.ogg",
        crunched: 0,
        start: 69959704,
        end: 69969246,
        audio: true,
      },
      {
        filename: "/resources/sounds/generic1.ogg",
        crunched: 0,
        start: 69969246,
        end: 69976381,
        audio: true,
      },
      {
        filename: "/resources/sounds/glass1.ogg",
        crunched: 0,
        start: 69976381,
        end: 69993335,
        audio: true,
      },
      {
        filename: "/resources/sounds/glass2.ogg",
        crunched: 0,
        start: 69993335,
        end: 70010132,
        audio: true,
      },
      {
        filename: "/resources/sounds/glass3.ogg",
        crunched: 0,
        start: 70010132,
        end: 70026704,
        audio: true,
      },
      {
        filename: "/resources/sounds/glass4.ogg",
        crunched: 0,
        start: 70026704,
        end: 70044208,
        audio: true,
      },
      {
        filename: "/resources/sounds/glass5.ogg",
        crunched: 0,
        start: 70044208,
        end: 70061343,
        audio: true,
      },
      {
        filename: "/resources/sounds/glass6.ogg",
        crunched: 0,
        start: 70061343,
        end: 70079388,
        audio: true,
      },
      {
        filename: "/resources/sounds/gold_seal.ogg",
        crunched: 0,
        start: 70079388,
        end: 70092672,
        audio: true,
      },
      {
        filename: "/resources/sounds/gong.ogg",
        crunched: 0,
        start: 70092672,
        end: 70110817,
        audio: true,
      },
      {
        filename: "/resources/sounds/highlight1.ogg",
        crunched: 0,
        start: 70110817,
        end: 70118004,
        audio: true,
      },
      {
        filename: "/resources/sounds/highlight2.ogg",
        crunched: 0,
        start: 70118004,
        end: 70131388,
        audio: true,
      },
      {
        filename: "/resources/sounds/holo1.ogg",
        crunched: 0,
        start: 70131388,
        end: 70143943,
        audio: true,
      },
      {
        filename: "/resources/sounds/introPad1.ogg",
        crunched: 0,
        start: 70143943,
        end: 70477961,
        audio: true,
      },
      {
        filename: "/resources/sounds/magic_crumple.ogg",
        crunched: 0,
        start: 70477961,
        end: 70564090,
        audio: true,
      },
      {
        filename: "/resources/sounds/magic_crumple2.ogg",
        crunched: 0,
        start: 70564090,
        end: 70599420,
        audio: true,
      },
      {
        filename: "/resources/sounds/magic_crumple3.ogg",
        crunched: 0,
        start: 70599420,
        end: 70623850,
        audio: true,
      },
      {
        filename: "/resources/sounds/multhit1.ogg",
        crunched: 0,
        start: 70623850,
        end: 70635932,
        audio: true,
      },
      {
        filename: "/resources/sounds/multhit2.ogg",
        crunched: 0,
        start: 70635932,
        end: 70650884,
        audio: true,
      },
      {
        filename: "/resources/sounds/music1.ogg",
        crunched: 0,
        start: 70650884,
        end: 73589626,
        audio: true,
      },
      {
        filename: "/resources/sounds/music2.ogg",
        crunched: 0,
        start: 73589626,
        end: 76204895,
        audio: true,
      },
      {
        filename: "/resources/sounds/music3.ogg",
        crunched: 0,
        start: 76204895,
        end: 78715953,
        audio: true,
      },
      {
        filename: "/resources/sounds/music4.ogg",
        crunched: 0,
        start: 78715953,
        end: 81524350,
        audio: true,
      },
      {
        filename: "/resources/sounds/music5.ogg",
        crunched: 0,
        start: 81524350,
        end: 84370178,
        audio: true,
      },
      {
        filename: "/resources/sounds/negative.ogg",
        crunched: 0,
        start: 84370178,
        end: 84383376,
        audio: true,
      },
      {
        filename: "/resources/sounds/other1.ogg",
        crunched: 0,
        start: 84383376,
        end: 84395524,
        audio: true,
      },
      {
        filename: "/resources/sounds/paper1.ogg",
        crunched: 0,
        start: 84395524,
        end: 84400796,
        audio: true,
      },
      {
        filename: "/resources/sounds/polychrome1.ogg",
        crunched: 0,
        start: 84400796,
        end: 84430817,
        audio: true,
      },
      {
        filename: "/resources/sounds/slice1.ogg",
        crunched: 0,
        start: 84430817,
        end: 84439314,
        audio: true,
      },
      {
        filename: "/resources/sounds/splash_buildup.ogg",
        crunched: 0,
        start: 84439314,
        end: 84778873,
        audio: true,
      },
      {
        filename: "/resources/sounds/tarot1.ogg",
        crunched: 0,
        start: 84778873,
        end: 84787994,
        audio: true,
      },
      {
        filename: "/resources/sounds/tarot2.ogg",
        crunched: 0,
        start: 84787994,
        end: 84798816,
        audio: true,
      },
      {
        filename: "/resources/sounds/timpani.ogg",
        crunched: 0,
        start: 84798816,
        end: 84813007,
        audio: true,
      },
      {
        filename: "/resources/sounds/voice1.ogg",
        crunched: 0,
        start: 84813007,
        end: 84820091,
        audio: true,
      },
      {
        filename: "/resources/sounds/voice10.ogg",
        crunched: 0,
        start: 84820091,
        end: 84827182,
        audio: true,
      },
      {
        filename: "/resources/sounds/voice11.ogg",
        crunched: 0,
        start: 84827182,
        end: 84834171,
        audio: true,
      },
      {
        filename: "/resources/sounds/voice2.ogg",
        crunched: 0,
        start: 84834171,
        end: 84841191,
        audio: true,
      },
      {
        filename: "/resources/sounds/voice3.ogg",
        crunched: 0,
        start: 84841191,
        end: 84848290,
        audio: true,
      },
      {
        filename: "/resources/sounds/voice4.ogg",
        crunched: 0,
        start: 84848290,
        end: 84855653,
        audio: true,
      },
      {
        filename: "/resources/sounds/voice5.ogg",
        crunched: 0,
        start: 84855653,
        end: 84862848,
        audio: true,
      },
      {
        filename: "/resources/sounds/voice6.ogg",
        crunched: 0,
        start: 84862848,
        end: 84869967,
        audio: true,
      },
      {
        filename: "/resources/sounds/voice7.ogg",
        crunched: 0,
        start: 84869967,
        end: 84877028,
        audio: true,
      },
      {
        filename: "/resources/sounds/voice8.ogg",
        crunched: 0,
        start: 84877028,
        end: 84884192,
        audio: true,
      },
      {
        filename: "/resources/sounds/voice9.ogg",
        crunched: 0,
        start: 84884192,
        end: 84891358,
        audio: true,
      },
      {
        filename: "/resources/sounds/whoosh.ogg",
        crunched: 0,
        start: 84891358,
        end: 84901270,
        audio: true,
      },
      {
        filename: "/resources/sounds/whoosh1.ogg",
        crunched: 0,
        start: 84901270,
        end: 84914172,
        audio: true,
      },
      {
        filename: "/resources/sounds/whoosh2.ogg",
        crunched: 0,
        start: 84914172,
        end: 84927020,
        audio: true,
      },
      {
        filename: "/resources/sounds/whoosh_long.ogg",
        crunched: 0,
        start: 84927020,
        end: 85041201,
        audio: true,
      },
      {
        filename: "/resources/sounds/win.ogg",
        crunched: 0,
        start: 85041201,
        end: 85077767,
        audio: true,
      },
      {
        filename: "/resources/textures/1x/8BitDeck.png",
        crunched: 0,
        start: 85077767,
        end: 85138906,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/8BitDeck_opt2.png",
        crunched: 0,
        start: 85138906,
        end: 85211441,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/BlindChips.png",
        crunched: 0,
        start: 85211441,
        end: 85391316,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/Enhancers.png",
        crunched: 0,
        start: 85391316,
        end: 85470667,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/Jokers.png",
        crunched: 0,
        start: 85470667,
        end: 86135918,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/ShopSignAnimation.png",
        crunched: 0,
        start: 86135918,
        end: 86150074,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/Tarots.png",
        crunched: 0,
        start: 86150074,
        end: 86281746,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/Vouchers.png",
        crunched: 0,
        start: 86281746,
        end: 86375490,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/balatro.png",
        crunched: 0,
        start: 86375490,
        end: 86419028,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/balatro_alt.png",
        crunched: 0,
        start: 86419028,
        end: 86453848,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/boosters.png",
        crunched: 0,
        start: 86453848,
        end: 86653645,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/chips.png",
        crunched: 0,
        start: 86653645,
        end: 86660884,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_AC_1.png",
        crunched: 0,
        start: 86660884,
        end: 86669712,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_AC_2.png",
        crunched: 0,
        start: 86669712,
        end: 86678538,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_AU_1.png",
        crunched: 0,
        start: 86678538,
        end: 86685897,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_AU_2.png",
        crunched: 0,
        start: 86685897,
        end: 86695035,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_BUG_1.png",
        crunched: 0,
        start: 86695035,
        end: 86705367,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_BUG_2.png",
        crunched: 0,
        start: 86705367,
        end: 86716932,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_C7_1.png",
        crunched: 0,
        start: 86716932,
        end: 86726234,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_C7_2.png",
        crunched: 0,
        start: 86726234,
        end: 86735512,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_CL_1.png",
        crunched: 0,
        start: 86735512,
        end: 86744832,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_CL_2.png",
        crunched: 0,
        start: 86744832,
        end: 86753620,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_CR_1.png",
        crunched: 0,
        start: 86753620,
        end: 86762354,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_CR_2.png",
        crunched: 0,
        start: 86762354,
        end: 86771763,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_CYP_1.png",
        crunched: 0,
        start: 86771763,
        end: 86780522,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_CYP_2.png",
        crunched: 0,
        start: 86780522,
        end: 86789299,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_D2_1.png",
        crunched: 0,
        start: 86789299,
        end: 86798028,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_D2_2.png",
        crunched: 0,
        start: 86798028,
        end: 86806812,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_DBD_1.png",
        crunched: 0,
        start: 86806812,
        end: 86815938,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_DBD_2.png",
        crunched: 0,
        start: 86815938,
        end: 86825310,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_DS_1.png",
        crunched: 0,
        start: 86825310,
        end: 86833205,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_DS_2.png",
        crunched: 0,
        start: 86833205,
        end: 86841125,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_DTD_1.png",
        crunched: 0,
        start: 86841125,
        end: 86849155,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_DTD_2.png",
        crunched: 0,
        start: 86849155,
        end: 86857287,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_EG_1.png",
        crunched: 0,
        start: 86857287,
        end: 86863130,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_EG_2.png",
        crunched: 0,
        start: 86863130,
        end: 86869220,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_FO_1.png",
        crunched: 0,
        start: 86869220,
        end: 86878546,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_FO_2.png",
        crunched: 0,
        start: 86878546,
        end: 86888187,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_PC_1.png",
        crunched: 0,
        start: 86888187,
        end: 86896339,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_PC_2.png",
        crunched: 0,
        start: 86896339,
        end: 86904811,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_R_1.png",
        crunched: 0,
        start: 86904811,
        end: 86916178,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_R_2.png",
        crunched: 0,
        start: 86916178,
        end: 86928164,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_SK_1.png",
        crunched: 0,
        start: 86928164,
        end: 86938629,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_SK_2.png",
        crunched: 0,
        start: 86938629,
        end: 86948976,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_STP_1.png",
        crunched: 0,
        start: 86948976,
        end: 86957581,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_STP_2.png",
        crunched: 0,
        start: 86957581,
        end: 86966190,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_STS_1.png",
        crunched: 0,
        start: 86966190,
        end: 86975649,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_STS_2.png",
        crunched: 0,
        start: 86975649,
        end: 86985820,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_SV_1.png",
        crunched: 0,
        start: 86985820,
        end: 86995434,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_SV_2.png",
        crunched: 0,
        start: 86995434,
        end: 87005681,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_TBoI_1.png",
        crunched: 0,
        start: 87005681,
        end: 87013759,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_TBoI_2.png",
        crunched: 0,
        start: 87013759,
        end: 87021498,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_TW_1.png",
        crunched: 0,
        start: 87021498,
        end: 87030707,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_TW_2.png",
        crunched: 0,
        start: 87030707,
        end: 87039792,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_VS_1.png",
        crunched: 0,
        start: 87039792,
        end: 87047254,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_VS_2.png",
        crunched: 0,
        start: 87047254,
        end: 87056406,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_WF_1.png",
        crunched: 0,
        start: 87056406,
        end: 87065014,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_WF_2.png",
        crunched: 0,
        start: 87065014,
        end: 87075162,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_XR_1.png",
        crunched: 0,
        start: 87075162,
        end: 87084971,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_XR_2.png",
        crunched: 0,
        start: 87084971,
        end: 87094711,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/gamepad_ui.png",
        crunched: 0,
        start: 87094711,
        end: 87135828,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/icons.png",
        crunched: 0,
        start: 87135828,
        end: 87149340,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/localthunk-logo.png",
        crunched: 0,
        start: 87149340,
        end: 87307160,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/playstack-logo.png",
        crunched: 0,
        start: 87307160,
        end: 87480947,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/stickers.png",
        crunched: 0,
        start: 87480947,
        end: 87490422,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/tags.png",
        crunched: 0,
        start: 87490422,
        end: 87501215,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/ui_assets.png",
        crunched: 0,
        start: 87501215,
        end: 87502810,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/ui_assets_opt2.png",
        crunched: 0,
        start: 87502810,
        end: 87504390,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/8BitDeck.png",
        crunched: 0,
        start: 87504390,
        end: 87664528,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/8BitDeck_opt2.png",
        crunched: 0,
        start: 87664528,
        end: 87834189,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/BlindChips.png",
        crunched: 0,
        start: 87834189,
        end: 88337355,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/Enhancers.png",
        crunched: 0,
        start: 88337355,
        end: 88484397,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/Jokers.png",
        crunched: 0,
        start: 88484397,
        end: 89875511,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/ShopSignAnimation.png",
        crunched: 0,
        start: 89875511,
        end: 89911330,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/Tarots.png",
        crunched: 0,
        start: 89911330,
        end: 90196637,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/Vouchers.png",
        crunched: 0,
        start: 90196637,
        end: 90412641,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/balatro.png",
        crunched: 0,
        start: 90412641,
        end: 90490456,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/balatro_alt.png",
        crunched: 0,
        start: 90490456,
        end: 90557362,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/boosters.png",
        crunched: 0,
        start: 90557362,
        end: 90892561,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/chips.png",
        crunched: 0,
        start: 90892561,
        end: 90906227,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_AC_1.png",
        crunched: 0,
        start: 90906227,
        end: 90923542,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_AC_2.png",
        crunched: 0,
        start: 90923542,
        end: 90940894,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_AU_1.png",
        crunched: 0,
        start: 90940894,
        end: 90956586,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_AU_2.png",
        crunched: 0,
        start: 90956586,
        end: 90973743,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_BUG_1.png",
        crunched: 0,
        start: 90973743,
        end: 90992717,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_BUG_2.png",
        crunched: 0,
        start: 90992717,
        end: 91012878,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_C7_1.png",
        crunched: 0,
        start: 91012878,
        end: 91030327,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_C7_2.png",
        crunched: 0,
        start: 91030327,
        end: 91048065,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_CL_1.png",
        crunched: 0,
        start: 91048065,
        end: 91065985,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_CL_2.png",
        crunched: 0,
        start: 91065985,
        end: 91083016,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_CR_1.png",
        crunched: 0,
        start: 91083016,
        end: 91099873,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_CR_2.png",
        crunched: 0,
        start: 91099873,
        end: 91117324,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_CYP_1.png",
        crunched: 0,
        start: 91117324,
        end: 91135230,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_CYP_2.png",
        crunched: 0,
        start: 91135230,
        end: 91153079,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_D2_1.png",
        crunched: 0,
        start: 91153079,
        end: 91169983,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_D2_2.png",
        crunched: 0,
        start: 91169983,
        end: 91186941,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_DBD_1.png",
        crunched: 0,
        start: 91186941,
        end: 91204542,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_DBD_2.png",
        crunched: 0,
        start: 91204542,
        end: 91222348,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_DS_1.png",
        crunched: 0,
        start: 91222348,
        end: 91238963,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_DS_2.png",
        crunched: 0,
        start: 91238963,
        end: 91255605,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_DTD_1.png",
        crunched: 0,
        start: 91255605,
        end: 91271220,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_DTD_2.png",
        crunched: 0,
        start: 91271220,
        end: 91286992,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_EG_1.png",
        crunched: 0,
        start: 91286992,
        end: 91300483,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_EG_2.png",
        crunched: 0,
        start: 91300483,
        end: 91314321,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_FO_1.png",
        crunched: 0,
        start: 91314321,
        end: 91332220,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_FO_2.png",
        crunched: 0,
        start: 91332220,
        end: 91350558,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_PC_1.png",
        crunched: 0,
        start: 91350558,
        end: 91367578,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_PC_2.png",
        crunched: 0,
        start: 91367578,
        end: 91384621,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_R_1.png",
        crunched: 0,
        start: 91384621,
        end: 91405229,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_R_2.png",
        crunched: 0,
        start: 91405229,
        end: 91427041,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_SK_1.png",
        crunched: 0,
        start: 91427041,
        end: 91446655,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_SK_2.png",
        crunched: 0,
        start: 91446655,
        end: 91465325,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_STP_1.png",
        crunched: 0,
        start: 91465325,
        end: 91482284,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_STP_2.png",
        crunched: 0,
        start: 91482284,
        end: 91499281,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_STS_1.png",
        crunched: 0,
        start: 91499281,
        end: 91517335,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_STS_2.png",
        crunched: 0,
        start: 91517335,
        end: 91536623,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_SV_1.png",
        crunched: 0,
        start: 91536623,
        end: 91554255,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_SV_2.png",
        crunched: 0,
        start: 91554255,
        end: 91572527,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_TBoI_1.png",
        crunched: 0,
        start: 91572527,
        end: 91588933,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_TBoI_2.png",
        crunched: 0,
        start: 91588933,
        end: 91605317,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_TW_1.png",
        crunched: 0,
        start: 91605317,
        end: 91622529,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_TW_2.png",
        crunched: 0,
        start: 91622529,
        end: 91639721,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_VS_1.png",
        crunched: 0,
        start: 91639721,
        end: 91655260,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_VS_2.png",
        crunched: 0,
        start: 91655260,
        end: 91672482,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_WF_1.png",
        crunched: 0,
        start: 91672482,
        end: 91690017,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_WF_2.png",
        crunched: 0,
        start: 91690017,
        end: 91708960,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_XR_1.png",
        crunched: 0,
        start: 91708960,
        end: 91727598,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_XR_2.png",
        crunched: 0,
        start: 91727598,
        end: 91745316,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/gamepad_ui.png",
        crunched: 0,
        start: 91745316,
        end: 91863135,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/icons.png",
        crunched: 0,
        start: 91863135,
        end: 91895408,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/localthunk-logo.png",
        crunched: 0,
        start: 91895408,
        end: 92396158,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/playstack-logo.png",
        crunched: 0,
        start: 92396158,
        end: 92854742,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/stickers.png",
        crunched: 0,
        start: 92854742,
        end: 92882700,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/tags.png",
        crunched: 0,
        start: 92882700,
        end: 92903173,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/ui_assets.png",
        crunched: 0,
        start: 92903173,
        end: 92906608,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/ui_assets_opt2.png",
        crunched: 0,
        start: 92906608,
        end: 92910043,
        audio: false,
      },
      {
        filename: "/resources/textures/README.txt",
        crunched: 0,
        start: 92910043,
        end: 92910472,
        audio: false,
      },
      {
        filename: "/tag.lua",
        crunched: 0,
        start: 92910472,
        end: 92935611,
        audio: false,
      },
      {
        filename: "/version.jkr",
        crunched: 0,
        start: 92935611,
        end: 92935654,
        audio: false,
      },
    ],
  });
})();
