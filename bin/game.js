var Module;

// DEBUG MODE FLAG
const DEBUG_MODE = true;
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
  // ignore placeholder (and error) its needed so thta it doesnt crash when updating
  loadPackage({
    package_uuid: "7edf7a8c-f692-46f8-b98c-3cae90bee7ab",
    remote_package_size: 92935706,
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
        end: 1540718,
        audio: false,
      },
      {
        filename: "/globals.lua",
        crunched: 0,
        start: 1540718,
        end: 1557418,
        audio: false,
      },
      {
        filename: "/localization/de.lua",
        crunched: 0,
        start: 1557418,
        end: 1712099,
        audio: false,
      },
      {
        filename: "/localization/en-us.lua",
        crunched: 0,
        start: 1712099,
        end: 1858785,
        audio: false,
      },
      {
        filename: "/localization/es_419.lua",
        crunched: 0,
        start: 1858785,
        end: 2012347,
        audio: false,
      },
      {
        filename: "/localization/es_ES.lua",
        crunched: 0,
        start: 2012347,
        end: 2166017,
        audio: false,
      },
      {
        filename: "/localization/fr.lua",
        crunched: 0,
        start: 2166017,
        end: 2323567,
        audio: false,
      },
      {
        filename: "/localization/id.lua",
        crunched: 0,
        start: 2323567,
        end: 2475224,
        audio: false,
      },
      {
        filename: "/localization/it.lua",
        crunched: 0,
        start: 2475224,
        end: 2627090,
        audio: false,
      },
      {
        filename: "/localization/ja.lua",
        crunched: 0,
        start: 2627090,
        end: 2795487,
        audio: false,
      },
      {
        filename: "/localization/ko.lua",
        crunched: 0,
        start: 2795487,
        end: 2955560,
        audio: false,
      },
      {
        filename: "/localization/nl.lua",
        crunched: 0,
        start: 2955560,
        end: 3108331,
        audio: false,
      },
      {
        filename: "/localization/pl.lua",
        crunched: 0,
        start: 3108331,
        end: 3263217,
        audio: false,
      },
      {
        filename: "/localization/pt_BR.lua",
        crunched: 0,
        start: 3263217,
        end: 3416599,
        audio: false,
      },
      {
        filename: "/localization/ru.lua",
        crunched: 0,
        start: 3416599,
        end: 3598470,
        audio: false,
      },
      {
        filename: "/localization/zh_CN.lua",
        crunched: 0,
        start: 3598470,
        end: 3745877,
        audio: false,
      },
      {
        filename: "/localization/zh_TW.lua",
        crunched: 0,
        start: 3745877,
        end: 3892919,
        audio: false,
      },
      {
        filename: "/main.lua",
        crunched: 0,
        start: 3892919,
        end: 3904932,
        audio: false,
      },
      {
        filename: "/resources/fonts/GoNotoCJKCore.ttf",
        crunched: 0,
        start: 3904932,
        end: 22404904,
        audio: false,
      },
      {
        filename: "/resources/fonts/GoNotoCurrent-Bold.ttf",
        crunched: 0,
        start: 22404904,
        end: 36938948,
        audio: false,
      },
      {
        filename: "/resources/fonts/NotoSans-Bold.ttf",
        crunched: 0,
        start: 36938948,
        end: 37521552,
        audio: false,
      },
      {
        filename: "/resources/fonts/NotoSansJP-Bold.ttf",
        crunched: 0,
        start: 37521552,
        end: 43249380,
        audio: false,
      },
      {
        filename: "/resources/fonts/NotoSansKR-Bold.ttf",
        crunched: 0,
        start: 43249380,
        end: 49440204,
        audio: false,
      },
      {
        filename: "/resources/fonts/NotoSansSC-Bold.ttf",
        crunched: 0,
        start: 49440204,
        end: 59990320,
        audio: false,
      },
      {
        filename: "/resources/fonts/NotoSansTC-Bold.ttf",
        crunched: 0,
        start: 59990320,
        end: 67095632,
        audio: false,
      },
      {
        filename: "/resources/fonts/m6x11plus.ttf",
        crunched: 0,
        start: 67095632,
        end: 67130697,
        audio: false,
      },
      {
        filename: "/resources/gamecontrollerdb.txt",
        crunched: 0,
        start: 67130697,
        end: 67528521,
        audio: false,
      },
      {
        filename: "/resources/shaders/CRT.fs",
        crunched: 0,
        start: 67528521,
        end: 67535791,
        audio: false,
      },
      {
        filename: "/resources/shaders/background.fs",
        crunched: 0,
        start: 67535791,
        end: 67538311,
        audio: false,
      },
      {
        filename: "/resources/shaders/booster.fs",
        crunched: 0,
        start: 67538311,
        end: 67543634,
        audio: false,
      },
      {
        filename: "/resources/shaders/debuff.fs",
        crunched: 0,
        start: 67543634,
        end: 67548798,
        audio: false,
      },
      {
        filename: "/resources/shaders/dissolve.fs",
        crunched: 0,
        start: 67548798,
        end: 67553067,
        audio: false,
      },
      {
        filename: "/resources/shaders/flame.fs",
        crunched: 0,
        start: 67553067,
        end: 67555916,
        audio: false,
      },
      {
        filename: "/resources/shaders/flash.fs",
        crunched: 0,
        start: 67555916,
        end: 67556817,
        audio: false,
      },
      {
        filename: "/resources/shaders/foil.fs",
        crunched: 0,
        start: 67556817,
        end: 67562752,
        audio: false,
      },
      {
        filename: "/resources/shaders/gold_seal.fs",
        crunched: 0,
        start: 67562752,
        end: 67563553,
        audio: false,
      },
      {
        filename: "/resources/shaders/holo.fs",
        crunched: 0,
        start: 67563553,
        end: 67569560,
        audio: false,
      },
      {
        filename: "/resources/shaders/hologram.fs",
        crunched: 0,
        start: 67569560,
        end: 67575322,
        audio: false,
      },
      {
        filename: "/resources/shaders/negative.fs",
        crunched: 0,
        start: 67575322,
        end: 67580216,
        audio: false,
      },
      {
        filename: "/resources/shaders/negative_shine.fs",
        crunched: 0,
        start: 67580216,
        end: 67585126,
        audio: false,
      },
      {
        filename: "/resources/shaders/played.fs",
        crunched: 0,
        start: 67585126,
        end: 67589916,
        audio: false,
      },
      {
        filename: "/resources/shaders/polychrome.fs",
        crunched: 0,
        start: 67589916,
        end: 67595742,
        audio: false,
      },
      {
        filename: "/resources/shaders/skew.fs",
        crunched: 0,
        start: 67595742,
        end: 67596413,
        audio: false,
      },
      {
        filename: "/resources/shaders/splash.fs",
        crunched: 0,
        start: 67596413,
        end: 67599020,
        audio: false,
      },
      {
        filename: "/resources/shaders/vortex.fs",
        crunched: 0,
        start: 67599020,
        end: 67599831,
        audio: false,
      },
      {
        filename: "/resources/shaders/voucher.fs",
        crunched: 0,
        start: 67599831,
        end: 67604660,
        audio: false,
      },
      {
        filename: "/resources/sounds/ambientFire1.ogg",
        crunched: 0,
        start: 67604660,
        end: 68082991,
        audio: true,
      },
      {
        filename: "/resources/sounds/ambientFire2.ogg",
        crunched: 0,
        start: 68082991,
        end: 68591488,
        audio: true,
      },
      {
        filename: "/resources/sounds/ambientFire3.ogg",
        crunched: 0,
        start: 68591488,
        end: 69095045,
        audio: true,
      },
      {
        filename: "/resources/sounds/ambientOrgan1.ogg",
        crunched: 0,
        start: 69095045,
        end: 69475998,
        audio: true,
      },
      {
        filename: "/resources/sounds/button.ogg",
        crunched: 0,
        start: 69475998,
        end: 69484131,
        audio: true,
      },
      {
        filename: "/resources/sounds/cancel.ogg",
        crunched: 0,
        start: 69484131,
        end: 69494211,
        audio: true,
      },
      {
        filename: "/resources/sounds/card1.ogg",
        crunched: 0,
        start: 69494211,
        end: 69508149,
        audio: true,
      },
      {
        filename: "/resources/sounds/card3.ogg",
        crunched: 0,
        start: 69508149,
        end: 69520021,
        audio: true,
      },
      {
        filename: "/resources/sounds/cardFan2.ogg",
        crunched: 0,
        start: 69520021,
        end: 69536490,
        audio: true,
      },
      {
        filename: "/resources/sounds/cardSlide1.ogg",
        crunched: 0,
        start: 69536490,
        end: 69547418,
        audio: true,
      },
      {
        filename: "/resources/sounds/cardSlide2.ogg",
        crunched: 0,
        start: 69547418,
        end: 69557301,
        audio: true,
      },
      {
        filename: "/resources/sounds/chips1.ogg",
        crunched: 0,
        start: 69557301,
        end: 69566285,
        audio: true,
      },
      {
        filename: "/resources/sounds/chips2.ogg",
        crunched: 0,
        start: 69566285,
        end: 69578402,
        audio: true,
      },
      {
        filename: "/resources/sounds/coin1.ogg",
        crunched: 0,
        start: 69578402,
        end: 69589711,
        audio: true,
      },
      {
        filename: "/resources/sounds/coin2.ogg",
        crunched: 0,
        start: 69589711,
        end: 69599437,
        audio: true,
      },
      {
        filename: "/resources/sounds/coin3.ogg",
        crunched: 0,
        start: 69599437,
        end: 69611100,
        audio: true,
      },
      {
        filename: "/resources/sounds/coin4.ogg",
        crunched: 0,
        start: 69611100,
        end: 69621625,
        audio: true,
      },
      {
        filename: "/resources/sounds/coin5.ogg",
        crunched: 0,
        start: 69621625,
        end: 69634727,
        audio: true,
      },
      {
        filename: "/resources/sounds/coin6.ogg",
        crunched: 0,
        start: 69634727,
        end: 69652778,
        audio: true,
      },
      {
        filename: "/resources/sounds/coin7.ogg",
        crunched: 0,
        start: 69652778,
        end: 69664093,
        audio: true,
      },
      {
        filename: "/resources/sounds/crumple1.ogg",
        crunched: 0,
        start: 69664093,
        end: 69678277,
        audio: true,
      },
      {
        filename: "/resources/sounds/crumple2.ogg",
        crunched: 0,
        start: 69678277,
        end: 69692613,
        audio: true,
      },
      {
        filename: "/resources/sounds/crumple3.ogg",
        crunched: 0,
        start: 69692613,
        end: 69705897,
        audio: true,
      },
      {
        filename: "/resources/sounds/crumple4.ogg",
        crunched: 0,
        start: 69705897,
        end: 69719029,
        audio: true,
      },
      {
        filename: "/resources/sounds/crumple5.ogg",
        crunched: 0,
        start: 69719029,
        end: 69732835,
        audio: true,
      },
      {
        filename: "/resources/sounds/crumpleLong1.ogg",
        crunched: 0,
        start: 69732835,
        end: 69783973,
        audio: true,
      },
      {
        filename: "/resources/sounds/crumpleLong2.ogg",
        crunched: 0,
        start: 69783973,
        end: 69838715,
        audio: true,
      },
      {
        filename: "/resources/sounds/explosion1.ogg",
        crunched: 0,
        start: 69838715,
        end: 69887141,
        audio: true,
      },
      {
        filename: "/resources/sounds/explosion_buildup1.ogg",
        crunched: 0,
        start: 69887141,
        end: 69918992,
        audio: true,
      },
      {
        filename: "/resources/sounds/explosion_release1.ogg",
        crunched: 0,
        start: 69918992,
        end: 69950990,
        audio: true,
      },
      {
        filename: "/resources/sounds/foil1.ogg",
        crunched: 0,
        start: 69950990,
        end: 69959756,
        audio: true,
      },
      {
        filename: "/resources/sounds/foil2.ogg",
        crunched: 0,
        start: 69959756,
        end: 69969298,
        audio: true,
      },
      {
        filename: "/resources/sounds/generic1.ogg",
        crunched: 0,
        start: 69969298,
        end: 69976433,
        audio: true,
      },
      {
        filename: "/resources/sounds/glass1.ogg",
        crunched: 0,
        start: 69976433,
        end: 69993387,
        audio: true,
      },
      {
        filename: "/resources/sounds/glass2.ogg",
        crunched: 0,
        start: 69993387,
        end: 70010184,
        audio: true,
      },
      {
        filename: "/resources/sounds/glass3.ogg",
        crunched: 0,
        start: 70010184,
        end: 70026756,
        audio: true,
      },
      {
        filename: "/resources/sounds/glass4.ogg",
        crunched: 0,
        start: 70026756,
        end: 70044260,
        audio: true,
      },
      {
        filename: "/resources/sounds/glass5.ogg",
        crunched: 0,
        start: 70044260,
        end: 70061395,
        audio: true,
      },
      {
        filename: "/resources/sounds/glass6.ogg",
        crunched: 0,
        start: 70061395,
        end: 70079440,
        audio: true,
      },
      {
        filename: "/resources/sounds/gold_seal.ogg",
        crunched: 0,
        start: 70079440,
        end: 70092724,
        audio: true,
      },
      {
        filename: "/resources/sounds/gong.ogg",
        crunched: 0,
        start: 70092724,
        end: 70110869,
        audio: true,
      },
      {
        filename: "/resources/sounds/highlight1.ogg",
        crunched: 0,
        start: 70110869,
        end: 70118056,
        audio: true,
      },
      {
        filename: "/resources/sounds/highlight2.ogg",
        crunched: 0,
        start: 70118056,
        end: 70131440,
        audio: true,
      },
      {
        filename: "/resources/sounds/holo1.ogg",
        crunched: 0,
        start: 70131440,
        end: 70143995,
        audio: true,
      },
      {
        filename: "/resources/sounds/introPad1.ogg",
        crunched: 0,
        start: 70143995,
        end: 70478013,
        audio: true,
      },
      {
        filename: "/resources/sounds/magic_crumple.ogg",
        crunched: 0,
        start: 70478013,
        end: 70564142,
        audio: true,
      },
      {
        filename: "/resources/sounds/magic_crumple2.ogg",
        crunched: 0,
        start: 70564142,
        end: 70599472,
        audio: true,
      },
      {
        filename: "/resources/sounds/magic_crumple3.ogg",
        crunched: 0,
        start: 70599472,
        end: 70623902,
        audio: true,
      },
      {
        filename: "/resources/sounds/multhit1.ogg",
        crunched: 0,
        start: 70623902,
        end: 70635984,
        audio: true,
      },
      {
        filename: "/resources/sounds/multhit2.ogg",
        crunched: 0,
        start: 70635984,
        end: 70650936,
        audio: true,
      },
      {
        filename: "/resources/sounds/music1.ogg",
        crunched: 0,
        start: 70650936,
        end: 73589678,
        audio: true,
      },
      {
        filename: "/resources/sounds/music2.ogg",
        crunched: 0,
        start: 73589678,
        end: 76204947,
        audio: true,
      },
      {
        filename: "/resources/sounds/music3.ogg",
        crunched: 0,
        start: 76204947,
        end: 78716005,
        audio: true,
      },
      {
        filename: "/resources/sounds/music4.ogg",
        crunched: 0,
        start: 78716005,
        end: 81524402,
        audio: true,
      },
      {
        filename: "/resources/sounds/music5.ogg",
        crunched: 0,
        start: 81524402,
        end: 84370230,
        audio: true,
      },
      {
        filename: "/resources/sounds/negative.ogg",
        crunched: 0,
        start: 84370230,
        end: 84383428,
        audio: true,
      },
      {
        filename: "/resources/sounds/other1.ogg",
        crunched: 0,
        start: 84383428,
        end: 84395576,
        audio: true,
      },
      {
        filename: "/resources/sounds/paper1.ogg",
        crunched: 0,
        start: 84395576,
        end: 84400848,
        audio: true,
      },
      {
        filename: "/resources/sounds/polychrome1.ogg",
        crunched: 0,
        start: 84400848,
        end: 84430869,
        audio: true,
      },
      {
        filename: "/resources/sounds/slice1.ogg",
        crunched: 0,
        start: 84430869,
        end: 84439366,
        audio: true,
      },
      {
        filename: "/resources/sounds/splash_buildup.ogg",
        crunched: 0,
        start: 84439366,
        end: 84778925,
        audio: true,
      },
      {
        filename: "/resources/sounds/tarot1.ogg",
        crunched: 0,
        start: 84778925,
        end: 84788046,
        audio: true,
      },
      {
        filename: "/resources/sounds/tarot2.ogg",
        crunched: 0,
        start: 84788046,
        end: 84798868,
        audio: true,
      },
      {
        filename: "/resources/sounds/timpani.ogg",
        crunched: 0,
        start: 84798868,
        end: 84813059,
        audio: true,
      },
      {
        filename: "/resources/sounds/voice1.ogg",
        crunched: 0,
        start: 84813059,
        end: 84820143,
        audio: true,
      },
      {
        filename: "/resources/sounds/voice10.ogg",
        crunched: 0,
        start: 84820143,
        end: 84827234,
        audio: true,
      },
      {
        filename: "/resources/sounds/voice11.ogg",
        crunched: 0,
        start: 84827234,
        end: 84834223,
        audio: true,
      },
      {
        filename: "/resources/sounds/voice2.ogg",
        crunched: 0,
        start: 84834223,
        end: 84841243,
        audio: true,
      },
      {
        filename: "/resources/sounds/voice3.ogg",
        crunched: 0,
        start: 84841243,
        end: 84848342,
        audio: true,
      },
      {
        filename: "/resources/sounds/voice4.ogg",
        crunched: 0,
        start: 84848342,
        end: 84855705,
        audio: true,
      },
      {
        filename: "/resources/sounds/voice5.ogg",
        crunched: 0,
        start: 84855705,
        end: 84862900,
        audio: true,
      },
      {
        filename: "/resources/sounds/voice6.ogg",
        crunched: 0,
        start: 84862900,
        end: 84870019,
        audio: true,
      },
      {
        filename: "/resources/sounds/voice7.ogg",
        crunched: 0,
        start: 84870019,
        end: 84877080,
        audio: true,
      },
      {
        filename: "/resources/sounds/voice8.ogg",
        crunched: 0,
        start: 84877080,
        end: 84884244,
        audio: true,
      },
      {
        filename: "/resources/sounds/voice9.ogg",
        crunched: 0,
        start: 84884244,
        end: 84891410,
        audio: true,
      },
      {
        filename: "/resources/sounds/whoosh.ogg",
        crunched: 0,
        start: 84891410,
        end: 84901322,
        audio: true,
      },
      {
        filename: "/resources/sounds/whoosh1.ogg",
        crunched: 0,
        start: 84901322,
        end: 84914224,
        audio: true,
      },
      {
        filename: "/resources/sounds/whoosh2.ogg",
        crunched: 0,
        start: 84914224,
        end: 84927072,
        audio: true,
      },
      {
        filename: "/resources/sounds/whoosh_long.ogg",
        crunched: 0,
        start: 84927072,
        end: 85041253,
        audio: true,
      },
      {
        filename: "/resources/sounds/win.ogg",
        crunched: 0,
        start: 85041253,
        end: 85077819,
        audio: true,
      },
      {
        filename: "/resources/textures/1x/8BitDeck.png",
        crunched: 0,
        start: 85077819,
        end: 85138958,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/8BitDeck_opt2.png",
        crunched: 0,
        start: 85138958,
        end: 85211493,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/BlindChips.png",
        crunched: 0,
        start: 85211493,
        end: 85391368,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/Enhancers.png",
        crunched: 0,
        start: 85391368,
        end: 85470719,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/Jokers.png",
        crunched: 0,
        start: 85470719,
        end: 86135970,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/ShopSignAnimation.png",
        crunched: 0,
        start: 86135970,
        end: 86150126,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/Tarots.png",
        crunched: 0,
        start: 86150126,
        end: 86281798,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/Vouchers.png",
        crunched: 0,
        start: 86281798,
        end: 86375542,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/balatro.png",
        crunched: 0,
        start: 86375542,
        end: 86419080,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/balatro_alt.png",
        crunched: 0,
        start: 86419080,
        end: 86453900,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/boosters.png",
        crunched: 0,
        start: 86453900,
        end: 86653697,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/chips.png",
        crunched: 0,
        start: 86653697,
        end: 86660936,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_AC_1.png",
        crunched: 0,
        start: 86660936,
        end: 86669764,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_AC_2.png",
        crunched: 0,
        start: 86669764,
        end: 86678590,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_AU_1.png",
        crunched: 0,
        start: 86678590,
        end: 86685949,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_AU_2.png",
        crunched: 0,
        start: 86685949,
        end: 86695087,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_BUG_1.png",
        crunched: 0,
        start: 86695087,
        end: 86705419,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_BUG_2.png",
        crunched: 0,
        start: 86705419,
        end: 86716984,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_C7_1.png",
        crunched: 0,
        start: 86716984,
        end: 86726286,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_C7_2.png",
        crunched: 0,
        start: 86726286,
        end: 86735564,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_CL_1.png",
        crunched: 0,
        start: 86735564,
        end: 86744884,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_CL_2.png",
        crunched: 0,
        start: 86744884,
        end: 86753672,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_CR_1.png",
        crunched: 0,
        start: 86753672,
        end: 86762406,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_CR_2.png",
        crunched: 0,
        start: 86762406,
        end: 86771815,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_CYP_1.png",
        crunched: 0,
        start: 86771815,
        end: 86780574,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_CYP_2.png",
        crunched: 0,
        start: 86780574,
        end: 86789351,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_D2_1.png",
        crunched: 0,
        start: 86789351,
        end: 86798080,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_D2_2.png",
        crunched: 0,
        start: 86798080,
        end: 86806864,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_DBD_1.png",
        crunched: 0,
        start: 86806864,
        end: 86815990,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_DBD_2.png",
        crunched: 0,
        start: 86815990,
        end: 86825362,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_DS_1.png",
        crunched: 0,
        start: 86825362,
        end: 86833257,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_DS_2.png",
        crunched: 0,
        start: 86833257,
        end: 86841177,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_DTD_1.png",
        crunched: 0,
        start: 86841177,
        end: 86849207,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_DTD_2.png",
        crunched: 0,
        start: 86849207,
        end: 86857339,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_EG_1.png",
        crunched: 0,
        start: 86857339,
        end: 86863182,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_EG_2.png",
        crunched: 0,
        start: 86863182,
        end: 86869272,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_FO_1.png",
        crunched: 0,
        start: 86869272,
        end: 86878598,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_FO_2.png",
        crunched: 0,
        start: 86878598,
        end: 86888239,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_PC_1.png",
        crunched: 0,
        start: 86888239,
        end: 86896391,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_PC_2.png",
        crunched: 0,
        start: 86896391,
        end: 86904863,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_R_1.png",
        crunched: 0,
        start: 86904863,
        end: 86916230,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_R_2.png",
        crunched: 0,
        start: 86916230,
        end: 86928216,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_SK_1.png",
        crunched: 0,
        start: 86928216,
        end: 86938681,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_SK_2.png",
        crunched: 0,
        start: 86938681,
        end: 86949028,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_STP_1.png",
        crunched: 0,
        start: 86949028,
        end: 86957633,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_STP_2.png",
        crunched: 0,
        start: 86957633,
        end: 86966242,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_STS_1.png",
        crunched: 0,
        start: 86966242,
        end: 86975701,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_STS_2.png",
        crunched: 0,
        start: 86975701,
        end: 86985872,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_SV_1.png",
        crunched: 0,
        start: 86985872,
        end: 86995486,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_SV_2.png",
        crunched: 0,
        start: 86995486,
        end: 87005733,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_TBoI_1.png",
        crunched: 0,
        start: 87005733,
        end: 87013811,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_TBoI_2.png",
        crunched: 0,
        start: 87013811,
        end: 87021550,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_TW_1.png",
        crunched: 0,
        start: 87021550,
        end: 87030759,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_TW_2.png",
        crunched: 0,
        start: 87030759,
        end: 87039844,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_VS_1.png",
        crunched: 0,
        start: 87039844,
        end: 87047306,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_VS_2.png",
        crunched: 0,
        start: 87047306,
        end: 87056458,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_WF_1.png",
        crunched: 0,
        start: 87056458,
        end: 87065066,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_WF_2.png",
        crunched: 0,
        start: 87065066,
        end: 87075214,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_XR_1.png",
        crunched: 0,
        start: 87075214,
        end: 87085023,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_XR_2.png",
        crunched: 0,
        start: 87085023,
        end: 87094763,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/gamepad_ui.png",
        crunched: 0,
        start: 87094763,
        end: 87135880,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/icons.png",
        crunched: 0,
        start: 87135880,
        end: 87149392,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/localthunk-logo.png",
        crunched: 0,
        start: 87149392,
        end: 87307212,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/playstack-logo.png",
        crunched: 0,
        start: 87307212,
        end: 87480999,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/stickers.png",
        crunched: 0,
        start: 87480999,
        end: 87490474,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/tags.png",
        crunched: 0,
        start: 87490474,
        end: 87501267,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/ui_assets.png",
        crunched: 0,
        start: 87501267,
        end: 87502862,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/ui_assets_opt2.png",
        crunched: 0,
        start: 87502862,
        end: 87504442,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/8BitDeck.png",
        crunched: 0,
        start: 87504442,
        end: 87664580,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/8BitDeck_opt2.png",
        crunched: 0,
        start: 87664580,
        end: 87834241,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/BlindChips.png",
        crunched: 0,
        start: 87834241,
        end: 88337407,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/Enhancers.png",
        crunched: 0,
        start: 88337407,
        end: 88484449,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/Jokers.png",
        crunched: 0,
        start: 88484449,
        end: 89875563,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/ShopSignAnimation.png",
        crunched: 0,
        start: 89875563,
        end: 89911382,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/Tarots.png",
        crunched: 0,
        start: 89911382,
        end: 90196689,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/Vouchers.png",
        crunched: 0,
        start: 90196689,
        end: 90412693,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/balatro.png",
        crunched: 0,
        start: 90412693,
        end: 90490508,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/balatro_alt.png",
        crunched: 0,
        start: 90490508,
        end: 90557414,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/boosters.png",
        crunched: 0,
        start: 90557414,
        end: 90892613,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/chips.png",
        crunched: 0,
        start: 90892613,
        end: 90906279,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_AC_1.png",
        crunched: 0,
        start: 90906279,
        end: 90923594,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_AC_2.png",
        crunched: 0,
        start: 90923594,
        end: 90940946,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_AU_1.png",
        crunched: 0,
        start: 90940946,
        end: 90956638,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_AU_2.png",
        crunched: 0,
        start: 90956638,
        end: 90973795,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_BUG_1.png",
        crunched: 0,
        start: 90973795,
        end: 90992769,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_BUG_2.png",
        crunched: 0,
        start: 90992769,
        end: 91012930,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_C7_1.png",
        crunched: 0,
        start: 91012930,
        end: 91030379,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_C7_2.png",
        crunched: 0,
        start: 91030379,
        end: 91048117,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_CL_1.png",
        crunched: 0,
        start: 91048117,
        end: 91066037,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_CL_2.png",
        crunched: 0,
        start: 91066037,
        end: 91083068,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_CR_1.png",
        crunched: 0,
        start: 91083068,
        end: 91099925,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_CR_2.png",
        crunched: 0,
        start: 91099925,
        end: 91117376,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_CYP_1.png",
        crunched: 0,
        start: 91117376,
        end: 91135282,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_CYP_2.png",
        crunched: 0,
        start: 91135282,
        end: 91153131,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_D2_1.png",
        crunched: 0,
        start: 91153131,
        end: 91170035,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_D2_2.png",
        crunched: 0,
        start: 91170035,
        end: 91186993,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_DBD_1.png",
        crunched: 0,
        start: 91186993,
        end: 91204594,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_DBD_2.png",
        crunched: 0,
        start: 91204594,
        end: 91222400,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_DS_1.png",
        crunched: 0,
        start: 91222400,
        end: 91239015,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_DS_2.png",
        crunched: 0,
        start: 91239015,
        end: 91255657,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_DTD_1.png",
        crunched: 0,
        start: 91255657,
        end: 91271272,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_DTD_2.png",
        crunched: 0,
        start: 91271272,
        end: 91287044,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_EG_1.png",
        crunched: 0,
        start: 91287044,
        end: 91300535,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_EG_2.png",
        crunched: 0,
        start: 91300535,
        end: 91314373,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_FO_1.png",
        crunched: 0,
        start: 91314373,
        end: 91332272,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_FO_2.png",
        crunched: 0,
        start: 91332272,
        end: 91350610,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_PC_1.png",
        crunched: 0,
        start: 91350610,
        end: 91367630,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_PC_2.png",
        crunched: 0,
        start: 91367630,
        end: 91384673,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_R_1.png",
        crunched: 0,
        start: 91384673,
        end: 91405281,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_R_2.png",
        crunched: 0,
        start: 91405281,
        end: 91427093,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_SK_1.png",
        crunched: 0,
        start: 91427093,
        end: 91446707,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_SK_2.png",
        crunched: 0,
        start: 91446707,
        end: 91465377,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_STP_1.png",
        crunched: 0,
        start: 91465377,
        end: 91482336,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_STP_2.png",
        crunched: 0,
        start: 91482336,
        end: 91499333,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_STS_1.png",
        crunched: 0,
        start: 91499333,
        end: 91517387,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_STS_2.png",
        crunched: 0,
        start: 91517387,
        end: 91536675,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_SV_1.png",
        crunched: 0,
        start: 91536675,
        end: 91554307,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_SV_2.png",
        crunched: 0,
        start: 91554307,
        end: 91572579,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_TBoI_1.png",
        crunched: 0,
        start: 91572579,
        end: 91588985,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_TBoI_2.png",
        crunched: 0,
        start: 91588985,
        end: 91605369,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_TW_1.png",
        crunched: 0,
        start: 91605369,
        end: 91622581,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_TW_2.png",
        crunched: 0,
        start: 91622581,
        end: 91639773,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_VS_1.png",
        crunched: 0,
        start: 91639773,
        end: 91655312,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_VS_2.png",
        crunched: 0,
        start: 91655312,
        end: 91672534,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_WF_1.png",
        crunched: 0,
        start: 91672534,
        end: 91690069,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_WF_2.png",
        crunched: 0,
        start: 91690069,
        end: 91709012,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_XR_1.png",
        crunched: 0,
        start: 91709012,
        end: 91727650,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_XR_2.png",
        crunched: 0,
        start: 91727650,
        end: 91745368,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/gamepad_ui.png",
        crunched: 0,
        start: 91745368,
        end: 91863187,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/icons.png",
        crunched: 0,
        start: 91863187,
        end: 91895460,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/localthunk-logo.png",
        crunched: 0,
        start: 91895460,
        end: 92396210,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/playstack-logo.png",
        crunched: 0,
        start: 92396210,
        end: 92854794,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/stickers.png",
        crunched: 0,
        start: 92854794,
        end: 92882752,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/tags.png",
        crunched: 0,
        start: 92882752,
        end: 92903225,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/ui_assets.png",
        crunched: 0,
        start: 92903225,
        end: 92906660,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/ui_assets_opt2.png",
        crunched: 0,
        start: 92906660,
        end: 92910095,
        audio: false,
      },
      {
        filename: "/resources/textures/README.txt",
        crunched: 0,
        start: 92910095,
        end: 92910524,
        audio: false,
      },
      {
        filename: "/tag.lua",
        crunched: 0,
        start: 92910524,
        end: 92935663,
        audio: false,
      },
      {
        filename: "/version.jkr",
        crunched: 0,
        start: 92935663,
        end: 92935706,
        audio: false,
      },
    ],
  });
})();
