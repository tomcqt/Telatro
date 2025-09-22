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
      PACKAGE_PATH = "https://telatro-cdn.tomcat.sh/"; //custom path because i couldnt host it :P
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
    var REMOTE_PACKAGE_NAME = "https://telatro-cdn.tomcat.sh/game.data";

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
    package_uuid: "9a9f109f-37a4-4ba5-bb68-a23d81ac2b87",
    remote_package_size: 92935466,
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
        end: 474517,
        audio: false,
      },
      {
        filename: "/engine/sprite.lua",
        crunched: 0,
        start: 474517,
        end: 482483,
        audio: false,
      },
      {
        filename: "/engine/string_packer.lua",
        crunched: 0,
        start: 482483,
        end: 485263,
        audio: false,
      },
      {
        filename: "/engine/text.lua",
        crunched: 0,
        start: 485263,
        end: 500219,
        audio: false,
      },
      {
        filename: "/engine/ui.lua",
        crunched: 0,
        start: 500219,
        end: 545516,
        audio: false,
      },
      {
        filename: "/functions/UI_definitions.lua",
        crunched: 0,
        start: 545516,
        end: 897779,
        audio: false,
      },
      {
        filename: "/functions/button_callbacks.lua",
        crunched: 0,
        start: 897779,
        end: 1015281,
        audio: false,
      },
      {
        filename: "/functions/common_events.lua",
        crunched: 0,
        start: 1015281,
        end: 1145939,
        audio: false,
      },
      {
        filename: "/functions/misc_functions.lua",
        crunched: 0,
        start: 1145939,
        end: 1219412,
        audio: false,
      },
      {
        filename: "/functions/state_events.lua",
        crunched: 0,
        start: 1219412,
        end: 1295374,
        audio: false,
      },
      {
        filename: "/functions/test_functions.lua",
        crunched: 0,
        start: 1295374,
        end: 1303523,
        audio: false,
      },
      {
        filename: "/game.lua",
        crunched: 0,
        start: 1303523,
        end: 1540512,
        audio: false,
      },
      {
        filename: "/globals.lua",
        crunched: 0,
        start: 1540512,
        end: 1557215,
        audio: false,
      },
      {
        filename: "/localization/de.lua",
        crunched: 0,
        start: 1557215,
        end: 1711896,
        audio: false,
      },
      {
        filename: "/localization/en-us.lua",
        crunched: 0,
        start: 1711896,
        end: 1858582,
        audio: false,
      },
      {
        filename: "/localization/es_419.lua",
        crunched: 0,
        start: 1858582,
        end: 2012144,
        audio: false,
      },
      {
        filename: "/localization/es_ES.lua",
        crunched: 0,
        start: 2012144,
        end: 2165814,
        audio: false,
      },
      {
        filename: "/localization/fr.lua",
        crunched: 0,
        start: 2165814,
        end: 2323364,
        audio: false,
      },
      {
        filename: "/localization/id.lua",
        crunched: 0,
        start: 2323364,
        end: 2475021,
        audio: false,
      },
      {
        filename: "/localization/it.lua",
        crunched: 0,
        start: 2475021,
        end: 2626887,
        audio: false,
      },
      {
        filename: "/localization/ja.lua",
        crunched: 0,
        start: 2626887,
        end: 2795284,
        audio: false,
      },
      {
        filename: "/localization/ko.lua",
        crunched: 0,
        start: 2795284,
        end: 2955357,
        audio: false,
      },
      {
        filename: "/localization/nl.lua",
        crunched: 0,
        start: 2955357,
        end: 3108128,
        audio: false,
      },
      {
        filename: "/localization/pl.lua",
        crunched: 0,
        start: 3108128,
        end: 3263014,
        audio: false,
      },
      {
        filename: "/localization/pt_BR.lua",
        crunched: 0,
        start: 3263014,
        end: 3416396,
        audio: false,
      },
      {
        filename: "/localization/ru.lua",
        crunched: 0,
        start: 3416396,
        end: 3598267,
        audio: false,
      },
      {
        filename: "/localization/zh_CN.lua",
        crunched: 0,
        start: 3598267,
        end: 3745674,
        audio: false,
      },
      {
        filename: "/localization/zh_TW.lua",
        crunched: 0,
        start: 3745674,
        end: 3892716,
        audio: false,
      },
      {
        filename: "/main.lua",
        crunched: 0,
        start: 3892716,
        end: 3904692,
        audio: false,
      },
      {
        filename: "/resources/fonts/GoNotoCJKCore.ttf",
        crunched: 0,
        start: 3904692,
        end: 22404664,
        audio: false,
      },
      {
        filename: "/resources/fonts/GoNotoCurrent-Bold.ttf",
        crunched: 0,
        start: 22404664,
        end: 36938708,
        audio: false,
      },
      {
        filename: "/resources/fonts/NotoSans-Bold.ttf",
        crunched: 0,
        start: 36938708,
        end: 37521312,
        audio: false,
      },
      {
        filename: "/resources/fonts/NotoSansJP-Bold.ttf",
        crunched: 0,
        start: 37521312,
        end: 43249140,
        audio: false,
      },
      {
        filename: "/resources/fonts/NotoSansKR-Bold.ttf",
        crunched: 0,
        start: 43249140,
        end: 49439964,
        audio: false,
      },
      {
        filename: "/resources/fonts/NotoSansSC-Bold.ttf",
        crunched: 0,
        start: 49439964,
        end: 59990080,
        audio: false,
      },
      {
        filename: "/resources/fonts/NotoSansTC-Bold.ttf",
        crunched: 0,
        start: 59990080,
        end: 67095392,
        audio: false,
      },
      {
        filename: "/resources/fonts/m6x11plus.ttf",
        crunched: 0,
        start: 67095392,
        end: 67130457,
        audio: false,
      },
      {
        filename: "/resources/gamecontrollerdb.txt",
        crunched: 0,
        start: 67130457,
        end: 67528281,
        audio: false,
      },
      {
        filename: "/resources/shaders/CRT.fs",
        crunched: 0,
        start: 67528281,
        end: 67535551,
        audio: false,
      },
      {
        filename: "/resources/shaders/background.fs",
        crunched: 0,
        start: 67535551,
        end: 67538071,
        audio: false,
      },
      {
        filename: "/resources/shaders/booster.fs",
        crunched: 0,
        start: 67538071,
        end: 67543394,
        audio: false,
      },
      {
        filename: "/resources/shaders/debuff.fs",
        crunched: 0,
        start: 67543394,
        end: 67548558,
        audio: false,
      },
      {
        filename: "/resources/shaders/dissolve.fs",
        crunched: 0,
        start: 67548558,
        end: 67552827,
        audio: false,
      },
      {
        filename: "/resources/shaders/flame.fs",
        crunched: 0,
        start: 67552827,
        end: 67555676,
        audio: false,
      },
      {
        filename: "/resources/shaders/flash.fs",
        crunched: 0,
        start: 67555676,
        end: 67556577,
        audio: false,
      },
      {
        filename: "/resources/shaders/foil.fs",
        crunched: 0,
        start: 67556577,
        end: 67562512,
        audio: false,
      },
      {
        filename: "/resources/shaders/gold_seal.fs",
        crunched: 0,
        start: 67562512,
        end: 67563313,
        audio: false,
      },
      {
        filename: "/resources/shaders/holo.fs",
        crunched: 0,
        start: 67563313,
        end: 67569320,
        audio: false,
      },
      {
        filename: "/resources/shaders/hologram.fs",
        crunched: 0,
        start: 67569320,
        end: 67575082,
        audio: false,
      },
      {
        filename: "/resources/shaders/negative.fs",
        crunched: 0,
        start: 67575082,
        end: 67579976,
        audio: false,
      },
      {
        filename: "/resources/shaders/negative_shine.fs",
        crunched: 0,
        start: 67579976,
        end: 67584886,
        audio: false,
      },
      {
        filename: "/resources/shaders/played.fs",
        crunched: 0,
        start: 67584886,
        end: 67589676,
        audio: false,
      },
      {
        filename: "/resources/shaders/polychrome.fs",
        crunched: 0,
        start: 67589676,
        end: 67595502,
        audio: false,
      },
      {
        filename: "/resources/shaders/skew.fs",
        crunched: 0,
        start: 67595502,
        end: 67596173,
        audio: false,
      },
      {
        filename: "/resources/shaders/splash.fs",
        crunched: 0,
        start: 67596173,
        end: 67598780,
        audio: false,
      },
      {
        filename: "/resources/shaders/vortex.fs",
        crunched: 0,
        start: 67598780,
        end: 67599591,
        audio: false,
      },
      {
        filename: "/resources/shaders/voucher.fs",
        crunched: 0,
        start: 67599591,
        end: 67604420,
        audio: false,
      },
      {
        filename: "/resources/sounds/ambientFire1.ogg",
        crunched: 0,
        start: 67604420,
        end: 68082751,
        audio: true,
      },
      {
        filename: "/resources/sounds/ambientFire2.ogg",
        crunched: 0,
        start: 68082751,
        end: 68591248,
        audio: true,
      },
      {
        filename: "/resources/sounds/ambientFire3.ogg",
        crunched: 0,
        start: 68591248,
        end: 69094805,
        audio: true,
      },
      {
        filename: "/resources/sounds/ambientOrgan1.ogg",
        crunched: 0,
        start: 69094805,
        end: 69475758,
        audio: true,
      },
      {
        filename: "/resources/sounds/button.ogg",
        crunched: 0,
        start: 69475758,
        end: 69483891,
        audio: true,
      },
      {
        filename: "/resources/sounds/cancel.ogg",
        crunched: 0,
        start: 69483891,
        end: 69493971,
        audio: true,
      },
      {
        filename: "/resources/sounds/card1.ogg",
        crunched: 0,
        start: 69493971,
        end: 69507909,
        audio: true,
      },
      {
        filename: "/resources/sounds/card3.ogg",
        crunched: 0,
        start: 69507909,
        end: 69519781,
        audio: true,
      },
      {
        filename: "/resources/sounds/cardFan2.ogg",
        crunched: 0,
        start: 69519781,
        end: 69536250,
        audio: true,
      },
      {
        filename: "/resources/sounds/cardSlide1.ogg",
        crunched: 0,
        start: 69536250,
        end: 69547178,
        audio: true,
      },
      {
        filename: "/resources/sounds/cardSlide2.ogg",
        crunched: 0,
        start: 69547178,
        end: 69557061,
        audio: true,
      },
      {
        filename: "/resources/sounds/chips1.ogg",
        crunched: 0,
        start: 69557061,
        end: 69566045,
        audio: true,
      },
      {
        filename: "/resources/sounds/chips2.ogg",
        crunched: 0,
        start: 69566045,
        end: 69578162,
        audio: true,
      },
      {
        filename: "/resources/sounds/coin1.ogg",
        crunched: 0,
        start: 69578162,
        end: 69589471,
        audio: true,
      },
      {
        filename: "/resources/sounds/coin2.ogg",
        crunched: 0,
        start: 69589471,
        end: 69599197,
        audio: true,
      },
      {
        filename: "/resources/sounds/coin3.ogg",
        crunched: 0,
        start: 69599197,
        end: 69610860,
        audio: true,
      },
      {
        filename: "/resources/sounds/coin4.ogg",
        crunched: 0,
        start: 69610860,
        end: 69621385,
        audio: true,
      },
      {
        filename: "/resources/sounds/coin5.ogg",
        crunched: 0,
        start: 69621385,
        end: 69634487,
        audio: true,
      },
      {
        filename: "/resources/sounds/coin6.ogg",
        crunched: 0,
        start: 69634487,
        end: 69652538,
        audio: true,
      },
      {
        filename: "/resources/sounds/coin7.ogg",
        crunched: 0,
        start: 69652538,
        end: 69663853,
        audio: true,
      },
      {
        filename: "/resources/sounds/crumple1.ogg",
        crunched: 0,
        start: 69663853,
        end: 69678037,
        audio: true,
      },
      {
        filename: "/resources/sounds/crumple2.ogg",
        crunched: 0,
        start: 69678037,
        end: 69692373,
        audio: true,
      },
      {
        filename: "/resources/sounds/crumple3.ogg",
        crunched: 0,
        start: 69692373,
        end: 69705657,
        audio: true,
      },
      {
        filename: "/resources/sounds/crumple4.ogg",
        crunched: 0,
        start: 69705657,
        end: 69718789,
        audio: true,
      },
      {
        filename: "/resources/sounds/crumple5.ogg",
        crunched: 0,
        start: 69718789,
        end: 69732595,
        audio: true,
      },
      {
        filename: "/resources/sounds/crumpleLong1.ogg",
        crunched: 0,
        start: 69732595,
        end: 69783733,
        audio: true,
      },
      {
        filename: "/resources/sounds/crumpleLong2.ogg",
        crunched: 0,
        start: 69783733,
        end: 69838475,
        audio: true,
      },
      {
        filename: "/resources/sounds/explosion1.ogg",
        crunched: 0,
        start: 69838475,
        end: 69886901,
        audio: true,
      },
      {
        filename: "/resources/sounds/explosion_buildup1.ogg",
        crunched: 0,
        start: 69886901,
        end: 69918752,
        audio: true,
      },
      {
        filename: "/resources/sounds/explosion_release1.ogg",
        crunched: 0,
        start: 69918752,
        end: 69950750,
        audio: true,
      },
      {
        filename: "/resources/sounds/foil1.ogg",
        crunched: 0,
        start: 69950750,
        end: 69959516,
        audio: true,
      },
      {
        filename: "/resources/sounds/foil2.ogg",
        crunched: 0,
        start: 69959516,
        end: 69969058,
        audio: true,
      },
      {
        filename: "/resources/sounds/generic1.ogg",
        crunched: 0,
        start: 69969058,
        end: 69976193,
        audio: true,
      },
      {
        filename: "/resources/sounds/glass1.ogg",
        crunched: 0,
        start: 69976193,
        end: 69993147,
        audio: true,
      },
      {
        filename: "/resources/sounds/glass2.ogg",
        crunched: 0,
        start: 69993147,
        end: 70009944,
        audio: true,
      },
      {
        filename: "/resources/sounds/glass3.ogg",
        crunched: 0,
        start: 70009944,
        end: 70026516,
        audio: true,
      },
      {
        filename: "/resources/sounds/glass4.ogg",
        crunched: 0,
        start: 70026516,
        end: 70044020,
        audio: true,
      },
      {
        filename: "/resources/sounds/glass5.ogg",
        crunched: 0,
        start: 70044020,
        end: 70061155,
        audio: true,
      },
      {
        filename: "/resources/sounds/glass6.ogg",
        crunched: 0,
        start: 70061155,
        end: 70079200,
        audio: true,
      },
      {
        filename: "/resources/sounds/gold_seal.ogg",
        crunched: 0,
        start: 70079200,
        end: 70092484,
        audio: true,
      },
      {
        filename: "/resources/sounds/gong.ogg",
        crunched: 0,
        start: 70092484,
        end: 70110629,
        audio: true,
      },
      {
        filename: "/resources/sounds/highlight1.ogg",
        crunched: 0,
        start: 70110629,
        end: 70117816,
        audio: true,
      },
      {
        filename: "/resources/sounds/highlight2.ogg",
        crunched: 0,
        start: 70117816,
        end: 70131200,
        audio: true,
      },
      {
        filename: "/resources/sounds/holo1.ogg",
        crunched: 0,
        start: 70131200,
        end: 70143755,
        audio: true,
      },
      {
        filename: "/resources/sounds/introPad1.ogg",
        crunched: 0,
        start: 70143755,
        end: 70477773,
        audio: true,
      },
      {
        filename: "/resources/sounds/magic_crumple.ogg",
        crunched: 0,
        start: 70477773,
        end: 70563902,
        audio: true,
      },
      {
        filename: "/resources/sounds/magic_crumple2.ogg",
        crunched: 0,
        start: 70563902,
        end: 70599232,
        audio: true,
      },
      {
        filename: "/resources/sounds/magic_crumple3.ogg",
        crunched: 0,
        start: 70599232,
        end: 70623662,
        audio: true,
      },
      {
        filename: "/resources/sounds/multhit1.ogg",
        crunched: 0,
        start: 70623662,
        end: 70635744,
        audio: true,
      },
      {
        filename: "/resources/sounds/multhit2.ogg",
        crunched: 0,
        start: 70635744,
        end: 70650696,
        audio: true,
      },
      {
        filename: "/resources/sounds/music1.ogg",
        crunched: 0,
        start: 70650696,
        end: 73589438,
        audio: true,
      },
      {
        filename: "/resources/sounds/music2.ogg",
        crunched: 0,
        start: 73589438,
        end: 76204707,
        audio: true,
      },
      {
        filename: "/resources/sounds/music3.ogg",
        crunched: 0,
        start: 76204707,
        end: 78715765,
        audio: true,
      },
      {
        filename: "/resources/sounds/music4.ogg",
        crunched: 0,
        start: 78715765,
        end: 81524162,
        audio: true,
      },
      {
        filename: "/resources/sounds/music5.ogg",
        crunched: 0,
        start: 81524162,
        end: 84369990,
        audio: true,
      },
      {
        filename: "/resources/sounds/negative.ogg",
        crunched: 0,
        start: 84369990,
        end: 84383188,
        audio: true,
      },
      {
        filename: "/resources/sounds/other1.ogg",
        crunched: 0,
        start: 84383188,
        end: 84395336,
        audio: true,
      },
      {
        filename: "/resources/sounds/paper1.ogg",
        crunched: 0,
        start: 84395336,
        end: 84400608,
        audio: true,
      },
      {
        filename: "/resources/sounds/polychrome1.ogg",
        crunched: 0,
        start: 84400608,
        end: 84430629,
        audio: true,
      },
      {
        filename: "/resources/sounds/slice1.ogg",
        crunched: 0,
        start: 84430629,
        end: 84439126,
        audio: true,
      },
      {
        filename: "/resources/sounds/splash_buildup.ogg",
        crunched: 0,
        start: 84439126,
        end: 84778685,
        audio: true,
      },
      {
        filename: "/resources/sounds/tarot1.ogg",
        crunched: 0,
        start: 84778685,
        end: 84787806,
        audio: true,
      },
      {
        filename: "/resources/sounds/tarot2.ogg",
        crunched: 0,
        start: 84787806,
        end: 84798628,
        audio: true,
      },
      {
        filename: "/resources/sounds/timpani.ogg",
        crunched: 0,
        start: 84798628,
        end: 84812819,
        audio: true,
      },
      {
        filename: "/resources/sounds/voice1.ogg",
        crunched: 0,
        start: 84812819,
        end: 84819903,
        audio: true,
      },
      {
        filename: "/resources/sounds/voice10.ogg",
        crunched: 0,
        start: 84819903,
        end: 84826994,
        audio: true,
      },
      {
        filename: "/resources/sounds/voice11.ogg",
        crunched: 0,
        start: 84826994,
        end: 84833983,
        audio: true,
      },
      {
        filename: "/resources/sounds/voice2.ogg",
        crunched: 0,
        start: 84833983,
        end: 84841003,
        audio: true,
      },
      {
        filename: "/resources/sounds/voice3.ogg",
        crunched: 0,
        start: 84841003,
        end: 84848102,
        audio: true,
      },
      {
        filename: "/resources/sounds/voice4.ogg",
        crunched: 0,
        start: 84848102,
        end: 84855465,
        audio: true,
      },
      {
        filename: "/resources/sounds/voice5.ogg",
        crunched: 0,
        start: 84855465,
        end: 84862660,
        audio: true,
      },
      {
        filename: "/resources/sounds/voice6.ogg",
        crunched: 0,
        start: 84862660,
        end: 84869779,
        audio: true,
      },
      {
        filename: "/resources/sounds/voice7.ogg",
        crunched: 0,
        start: 84869779,
        end: 84876840,
        audio: true,
      },
      {
        filename: "/resources/sounds/voice8.ogg",
        crunched: 0,
        start: 84876840,
        end: 84884004,
        audio: true,
      },
      {
        filename: "/resources/sounds/voice9.ogg",
        crunched: 0,
        start: 84884004,
        end: 84891170,
        audio: true,
      },
      {
        filename: "/resources/sounds/whoosh.ogg",
        crunched: 0,
        start: 84891170,
        end: 84901082,
        audio: true,
      },
      {
        filename: "/resources/sounds/whoosh1.ogg",
        crunched: 0,
        start: 84901082,
        end: 84913984,
        audio: true,
      },
      {
        filename: "/resources/sounds/whoosh2.ogg",
        crunched: 0,
        start: 84913984,
        end: 84926832,
        audio: true,
      },
      {
        filename: "/resources/sounds/whoosh_long.ogg",
        crunched: 0,
        start: 84926832,
        end: 85041013,
        audio: true,
      },
      {
        filename: "/resources/sounds/win.ogg",
        crunched: 0,
        start: 85041013,
        end: 85077579,
        audio: true,
      },
      {
        filename: "/resources/textures/1x/8BitDeck.png",
        crunched: 0,
        start: 85077579,
        end: 85138718,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/8BitDeck_opt2.png",
        crunched: 0,
        start: 85138718,
        end: 85211253,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/BlindChips.png",
        crunched: 0,
        start: 85211253,
        end: 85391128,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/Enhancers.png",
        crunched: 0,
        start: 85391128,
        end: 85470479,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/Jokers.png",
        crunched: 0,
        start: 85470479,
        end: 86135730,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/ShopSignAnimation.png",
        crunched: 0,
        start: 86135730,
        end: 86149886,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/Tarots.png",
        crunched: 0,
        start: 86149886,
        end: 86281558,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/Vouchers.png",
        crunched: 0,
        start: 86281558,
        end: 86375302,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/balatro.png",
        crunched: 0,
        start: 86375302,
        end: 86418840,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/balatro_alt.png",
        crunched: 0,
        start: 86418840,
        end: 86453660,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/boosters.png",
        crunched: 0,
        start: 86453660,
        end: 86653457,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/chips.png",
        crunched: 0,
        start: 86653457,
        end: 86660696,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_AC_1.png",
        crunched: 0,
        start: 86660696,
        end: 86669524,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_AC_2.png",
        crunched: 0,
        start: 86669524,
        end: 86678350,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_AU_1.png",
        crunched: 0,
        start: 86678350,
        end: 86685709,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_AU_2.png",
        crunched: 0,
        start: 86685709,
        end: 86694847,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_BUG_1.png",
        crunched: 0,
        start: 86694847,
        end: 86705179,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_BUG_2.png",
        crunched: 0,
        start: 86705179,
        end: 86716744,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_C7_1.png",
        crunched: 0,
        start: 86716744,
        end: 86726046,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_C7_2.png",
        crunched: 0,
        start: 86726046,
        end: 86735324,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_CL_1.png",
        crunched: 0,
        start: 86735324,
        end: 86744644,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_CL_2.png",
        crunched: 0,
        start: 86744644,
        end: 86753432,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_CR_1.png",
        crunched: 0,
        start: 86753432,
        end: 86762166,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_CR_2.png",
        crunched: 0,
        start: 86762166,
        end: 86771575,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_CYP_1.png",
        crunched: 0,
        start: 86771575,
        end: 86780334,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_CYP_2.png",
        crunched: 0,
        start: 86780334,
        end: 86789111,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_D2_1.png",
        crunched: 0,
        start: 86789111,
        end: 86797840,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_D2_2.png",
        crunched: 0,
        start: 86797840,
        end: 86806624,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_DBD_1.png",
        crunched: 0,
        start: 86806624,
        end: 86815750,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_DBD_2.png",
        crunched: 0,
        start: 86815750,
        end: 86825122,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_DS_1.png",
        crunched: 0,
        start: 86825122,
        end: 86833017,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_DS_2.png",
        crunched: 0,
        start: 86833017,
        end: 86840937,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_DTD_1.png",
        crunched: 0,
        start: 86840937,
        end: 86848967,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_DTD_2.png",
        crunched: 0,
        start: 86848967,
        end: 86857099,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_EG_1.png",
        crunched: 0,
        start: 86857099,
        end: 86862942,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_EG_2.png",
        crunched: 0,
        start: 86862942,
        end: 86869032,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_FO_1.png",
        crunched: 0,
        start: 86869032,
        end: 86878358,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_FO_2.png",
        crunched: 0,
        start: 86878358,
        end: 86887999,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_PC_1.png",
        crunched: 0,
        start: 86887999,
        end: 86896151,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_PC_2.png",
        crunched: 0,
        start: 86896151,
        end: 86904623,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_R_1.png",
        crunched: 0,
        start: 86904623,
        end: 86915990,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_R_2.png",
        crunched: 0,
        start: 86915990,
        end: 86927976,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_SK_1.png",
        crunched: 0,
        start: 86927976,
        end: 86938441,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_SK_2.png",
        crunched: 0,
        start: 86938441,
        end: 86948788,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_STP_1.png",
        crunched: 0,
        start: 86948788,
        end: 86957393,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_STP_2.png",
        crunched: 0,
        start: 86957393,
        end: 86966002,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_STS_1.png",
        crunched: 0,
        start: 86966002,
        end: 86975461,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_STS_2.png",
        crunched: 0,
        start: 86975461,
        end: 86985632,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_SV_1.png",
        crunched: 0,
        start: 86985632,
        end: 86995246,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_SV_2.png",
        crunched: 0,
        start: 86995246,
        end: 87005493,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_TBoI_1.png",
        crunched: 0,
        start: 87005493,
        end: 87013571,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_TBoI_2.png",
        crunched: 0,
        start: 87013571,
        end: 87021310,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_TW_1.png",
        crunched: 0,
        start: 87021310,
        end: 87030519,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_TW_2.png",
        crunched: 0,
        start: 87030519,
        end: 87039604,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_VS_1.png",
        crunched: 0,
        start: 87039604,
        end: 87047066,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_VS_2.png",
        crunched: 0,
        start: 87047066,
        end: 87056218,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_WF_1.png",
        crunched: 0,
        start: 87056218,
        end: 87064826,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_WF_2.png",
        crunched: 0,
        start: 87064826,
        end: 87074974,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_XR_1.png",
        crunched: 0,
        start: 87074974,
        end: 87084783,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/collabs/collab_XR_2.png",
        crunched: 0,
        start: 87084783,
        end: 87094523,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/gamepad_ui.png",
        crunched: 0,
        start: 87094523,
        end: 87135640,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/icons.png",
        crunched: 0,
        start: 87135640,
        end: 87149152,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/localthunk-logo.png",
        crunched: 0,
        start: 87149152,
        end: 87306972,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/playstack-logo.png",
        crunched: 0,
        start: 87306972,
        end: 87480759,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/stickers.png",
        crunched: 0,
        start: 87480759,
        end: 87490234,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/tags.png",
        crunched: 0,
        start: 87490234,
        end: 87501027,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/ui_assets.png",
        crunched: 0,
        start: 87501027,
        end: 87502622,
        audio: false,
      },
      {
        filename: "/resources/textures/1x/ui_assets_opt2.png",
        crunched: 0,
        start: 87502622,
        end: 87504202,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/8BitDeck.png",
        crunched: 0,
        start: 87504202,
        end: 87664340,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/8BitDeck_opt2.png",
        crunched: 0,
        start: 87664340,
        end: 87834001,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/BlindChips.png",
        crunched: 0,
        start: 87834001,
        end: 88337167,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/Enhancers.png",
        crunched: 0,
        start: 88337167,
        end: 88484209,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/Jokers.png",
        crunched: 0,
        start: 88484209,
        end: 89875323,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/ShopSignAnimation.png",
        crunched: 0,
        start: 89875323,
        end: 89911142,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/Tarots.png",
        crunched: 0,
        start: 89911142,
        end: 90196449,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/Vouchers.png",
        crunched: 0,
        start: 90196449,
        end: 90412453,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/balatro.png",
        crunched: 0,
        start: 90412453,
        end: 90490268,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/balatro_alt.png",
        crunched: 0,
        start: 90490268,
        end: 90557174,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/boosters.png",
        crunched: 0,
        start: 90557174,
        end: 90892373,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/chips.png",
        crunched: 0,
        start: 90892373,
        end: 90906039,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_AC_1.png",
        crunched: 0,
        start: 90906039,
        end: 90923354,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_AC_2.png",
        crunched: 0,
        start: 90923354,
        end: 90940706,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_AU_1.png",
        crunched: 0,
        start: 90940706,
        end: 90956398,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_AU_2.png",
        crunched: 0,
        start: 90956398,
        end: 90973555,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_BUG_1.png",
        crunched: 0,
        start: 90973555,
        end: 90992529,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_BUG_2.png",
        crunched: 0,
        start: 90992529,
        end: 91012690,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_C7_1.png",
        crunched: 0,
        start: 91012690,
        end: 91030139,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_C7_2.png",
        crunched: 0,
        start: 91030139,
        end: 91047877,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_CL_1.png",
        crunched: 0,
        start: 91047877,
        end: 91065797,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_CL_2.png",
        crunched: 0,
        start: 91065797,
        end: 91082828,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_CR_1.png",
        crunched: 0,
        start: 91082828,
        end: 91099685,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_CR_2.png",
        crunched: 0,
        start: 91099685,
        end: 91117136,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_CYP_1.png",
        crunched: 0,
        start: 91117136,
        end: 91135042,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_CYP_2.png",
        crunched: 0,
        start: 91135042,
        end: 91152891,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_D2_1.png",
        crunched: 0,
        start: 91152891,
        end: 91169795,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_D2_2.png",
        crunched: 0,
        start: 91169795,
        end: 91186753,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_DBD_1.png",
        crunched: 0,
        start: 91186753,
        end: 91204354,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_DBD_2.png",
        crunched: 0,
        start: 91204354,
        end: 91222160,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_DS_1.png",
        crunched: 0,
        start: 91222160,
        end: 91238775,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_DS_2.png",
        crunched: 0,
        start: 91238775,
        end: 91255417,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_DTD_1.png",
        crunched: 0,
        start: 91255417,
        end: 91271032,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_DTD_2.png",
        crunched: 0,
        start: 91271032,
        end: 91286804,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_EG_1.png",
        crunched: 0,
        start: 91286804,
        end: 91300295,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_EG_2.png",
        crunched: 0,
        start: 91300295,
        end: 91314133,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_FO_1.png",
        crunched: 0,
        start: 91314133,
        end: 91332032,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_FO_2.png",
        crunched: 0,
        start: 91332032,
        end: 91350370,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_PC_1.png",
        crunched: 0,
        start: 91350370,
        end: 91367390,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_PC_2.png",
        crunched: 0,
        start: 91367390,
        end: 91384433,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_R_1.png",
        crunched: 0,
        start: 91384433,
        end: 91405041,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_R_2.png",
        crunched: 0,
        start: 91405041,
        end: 91426853,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_SK_1.png",
        crunched: 0,
        start: 91426853,
        end: 91446467,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_SK_2.png",
        crunched: 0,
        start: 91446467,
        end: 91465137,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_STP_1.png",
        crunched: 0,
        start: 91465137,
        end: 91482096,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_STP_2.png",
        crunched: 0,
        start: 91482096,
        end: 91499093,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_STS_1.png",
        crunched: 0,
        start: 91499093,
        end: 91517147,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_STS_2.png",
        crunched: 0,
        start: 91517147,
        end: 91536435,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_SV_1.png",
        crunched: 0,
        start: 91536435,
        end: 91554067,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_SV_2.png",
        crunched: 0,
        start: 91554067,
        end: 91572339,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_TBoI_1.png",
        crunched: 0,
        start: 91572339,
        end: 91588745,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_TBoI_2.png",
        crunched: 0,
        start: 91588745,
        end: 91605129,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_TW_1.png",
        crunched: 0,
        start: 91605129,
        end: 91622341,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_TW_2.png",
        crunched: 0,
        start: 91622341,
        end: 91639533,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_VS_1.png",
        crunched: 0,
        start: 91639533,
        end: 91655072,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_VS_2.png",
        crunched: 0,
        start: 91655072,
        end: 91672294,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_WF_1.png",
        crunched: 0,
        start: 91672294,
        end: 91689829,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_WF_2.png",
        crunched: 0,
        start: 91689829,
        end: 91708772,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_XR_1.png",
        crunched: 0,
        start: 91708772,
        end: 91727410,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/collabs/collab_XR_2.png",
        crunched: 0,
        start: 91727410,
        end: 91745128,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/gamepad_ui.png",
        crunched: 0,
        start: 91745128,
        end: 91862947,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/icons.png",
        crunched: 0,
        start: 91862947,
        end: 91895220,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/localthunk-logo.png",
        crunched: 0,
        start: 91895220,
        end: 92395970,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/playstack-logo.png",
        crunched: 0,
        start: 92395970,
        end: 92854554,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/stickers.png",
        crunched: 0,
        start: 92854554,
        end: 92882512,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/tags.png",
        crunched: 0,
        start: 92882512,
        end: 92902985,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/ui_assets.png",
        crunched: 0,
        start: 92902985,
        end: 92906420,
        audio: false,
      },
      {
        filename: "/resources/textures/2x/ui_assets_opt2.png",
        crunched: 0,
        start: 92906420,
        end: 92909855,
        audio: false,
      },
      {
        filename: "/resources/textures/README.txt",
        crunched: 0,
        start: 92909855,
        end: 92910284,
        audio: false,
      },
      {
        filename: "/tag.lua",
        crunched: 0,
        start: 92910284,
        end: 92935423,
        audio: false,
      },
      {
        filename: "/version.jkr",
        crunched: 0,
        start: 92935423,
        end: 92935466,
        audio: false,
      },
    ],
  });
})();
