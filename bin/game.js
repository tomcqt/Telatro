var Module;

// DEBUG MODE FLAG
const DEBUG_MODE = false;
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
  // ignore placeholder (and error) its needed so that it doesnt crash after updating the lua code (gets replaced by setup_loadPackage.py in build.sh)
  loadPackage({"package_uuid":"3e99bc05-89c0-4c20-8a82-dcec255e9d3b","remote_package_size":92935745,"files":[{"filename":"/back.lua","crunched":0,"start":0,"end":12555,"audio":false},{"filename":"/blind.lua","crunched":0,"start":12555,"end":40089,"audio":false},{"filename":"/card.lua","crunched":0,"start":40089,"end":282640,"audio":false},{"filename":"/card_character.lua","crunched":0,"start":282640,"end":287998,"audio":false},{"filename":"/cardarea.lua","crunched":0,"start":287998,"end":320080,"audio":false},{"filename":"/challenges.lua","crunched":0,"start":320080,"end":344012,"audio":false},{"filename":"/conf.lua","crunched":0,"start":344012,"end":344222,"audio":false},{"filename":"/engine/animatedsprite.lua","crunched":0,"start":344222,"end":347494,"audio":false},{"filename":"/engine/controller.lua","crunched":0,"start":347494,"end":408148,"audio":false},{"filename":"/engine/event.lua","crunched":0,"start":408148,"end":415182,"audio":false},{"filename":"/engine/http_manager.lua","crunched":0,"start":415182,"end":415852,"audio":false},{"filename":"/engine/moveable.lua","crunched":0,"start":415852,"end":436383,"audio":false},{"filename":"/engine/node.lua","crunched":0,"start":436383,"end":452100,"audio":false},{"filename":"/engine/object.lua","crunched":0,"start":452100,"end":452766,"audio":false},{"filename":"/engine/particles.lua","crunched":0,"start":452766,"end":459361,"audio":false},{"filename":"/engine/profile.lua","crunched":0,"start":459361,"end":463934,"audio":false},{"filename":"/engine/save_manager.lua","crunched":0,"start":463934,"end":467728,"audio":false},{"filename":"/engine/sound_manager.lua","crunched":0,"start":467728,"end":474656,"audio":false},{"filename":"/engine/sprite.lua","crunched":0,"start":474656,"end":482622,"audio":false},{"filename":"/engine/string_packer.lua","crunched":0,"start":482622,"end":485402,"audio":false},{"filename":"/engine/text.lua","crunched":0,"start":485402,"end":500358,"audio":false},{"filename":"/engine/ui.lua","crunched":0,"start":500358,"end":545655,"audio":false},{"filename":"/functions/UI_definitions.lua","crunched":0,"start":545655,"end":897898,"audio":false},{"filename":"/functions/button_callbacks.lua","crunched":0,"start":897898,"end":1015393,"audio":false},{"filename":"/functions/common_events.lua","crunched":0,"start":1015393,"end":1146051,"audio":false},{"filename":"/functions/misc_functions.lua","crunched":0,"start":1146051,"end":1219566,"audio":false},{"filename":"/functions/state_events.lua","crunched":0,"start":1219566,"end":1295528,"audio":false},{"filename":"/functions/test_functions.lua","crunched":0,"start":1295528,"end":1303677,"audio":false},{"filename":"/game.lua","crunched":0,"start":1303677,"end":1540757,"audio":false},{"filename":"/globals.lua","crunched":0,"start":1540757,"end":1557457,"audio":false},{"filename":"/localization/de.lua","crunched":0,"start":1557457,"end":1712138,"audio":false},{"filename":"/localization/en-us.lua","crunched":0,"start":1712138,"end":1858824,"audio":false},{"filename":"/localization/es_419.lua","crunched":0,"start":1858824,"end":2012386,"audio":false},{"filename":"/localization/es_ES.lua","crunched":0,"start":2012386,"end":2166056,"audio":false},{"filename":"/localization/fr.lua","crunched":0,"start":2166056,"end":2323606,"audio":false},{"filename":"/localization/id.lua","crunched":0,"start":2323606,"end":2475263,"audio":false},{"filename":"/localization/it.lua","crunched":0,"start":2475263,"end":2627129,"audio":false},{"filename":"/localization/ja.lua","crunched":0,"start":2627129,"end":2795526,"audio":false},{"filename":"/localization/ko.lua","crunched":0,"start":2795526,"end":2955599,"audio":false},{"filename":"/localization/nl.lua","crunched":0,"start":2955599,"end":3108370,"audio":false},{"filename":"/localization/pl.lua","crunched":0,"start":3108370,"end":3263256,"audio":false},{"filename":"/localization/pt_BR.lua","crunched":0,"start":3263256,"end":3416638,"audio":false},{"filename":"/localization/ru.lua","crunched":0,"start":3416638,"end":3598509,"audio":false},{"filename":"/localization/zh_CN.lua","crunched":0,"start":3598509,"end":3745916,"audio":false},{"filename":"/localization/zh_TW.lua","crunched":0,"start":3745916,"end":3892958,"audio":false},{"filename":"/main.lua","crunched":0,"start":3892958,"end":3904971,"audio":false},{"filename":"/resources/fonts/GoNotoCJKCore.ttf","crunched":0,"start":3904971,"end":22404943,"audio":false},{"filename":"/resources/fonts/GoNotoCurrent-Bold.ttf","crunched":0,"start":22404943,"end":36938987,"audio":false},{"filename":"/resources/fonts/NotoSans-Bold.ttf","crunched":0,"start":36938987,"end":37521591,"audio":false},{"filename":"/resources/fonts/NotoSansJP-Bold.ttf","crunched":0,"start":37521591,"end":43249419,"audio":false},{"filename":"/resources/fonts/NotoSansKR-Bold.ttf","crunched":0,"start":43249419,"end":49440243,"audio":false},{"filename":"/resources/fonts/NotoSansSC-Bold.ttf","crunched":0,"start":49440243,"end":59990359,"audio":false},{"filename":"/resources/fonts/NotoSansTC-Bold.ttf","crunched":0,"start":59990359,"end":67095671,"audio":false},{"filename":"/resources/fonts/m6x11plus.ttf","crunched":0,"start":67095671,"end":67130736,"audio":false},{"filename":"/resources/gamecontrollerdb.txt","crunched":0,"start":67130736,"end":67528560,"audio":false},{"filename":"/resources/shaders/CRT.fs","crunched":0,"start":67528560,"end":67535830,"audio":false},{"filename":"/resources/shaders/background.fs","crunched":0,"start":67535830,"end":67538350,"audio":false},{"filename":"/resources/shaders/booster.fs","crunched":0,"start":67538350,"end":67543673,"audio":false},{"filename":"/resources/shaders/debuff.fs","crunched":0,"start":67543673,"end":67548837,"audio":false},{"filename":"/resources/shaders/dissolve.fs","crunched":0,"start":67548837,"end":67553106,"audio":false},{"filename":"/resources/shaders/flame.fs","crunched":0,"start":67553106,"end":67555955,"audio":false},{"filename":"/resources/shaders/flash.fs","crunched":0,"start":67555955,"end":67556856,"audio":false},{"filename":"/resources/shaders/foil.fs","crunched":0,"start":67556856,"end":67562791,"audio":false},{"filename":"/resources/shaders/gold_seal.fs","crunched":0,"start":67562791,"end":67563592,"audio":false},{"filename":"/resources/shaders/holo.fs","crunched":0,"start":67563592,"end":67569599,"audio":false},{"filename":"/resources/shaders/hologram.fs","crunched":0,"start":67569599,"end":67575361,"audio":false},{"filename":"/resources/shaders/negative.fs","crunched":0,"start":67575361,"end":67580255,"audio":false},{"filename":"/resources/shaders/negative_shine.fs","crunched":0,"start":67580255,"end":67585165,"audio":false},{"filename":"/resources/shaders/played.fs","crunched":0,"start":67585165,"end":67589955,"audio":false},{"filename":"/resources/shaders/polychrome.fs","crunched":0,"start":67589955,"end":67595781,"audio":false},{"filename":"/resources/shaders/skew.fs","crunched":0,"start":67595781,"end":67596452,"audio":false},{"filename":"/resources/shaders/splash.fs","crunched":0,"start":67596452,"end":67599059,"audio":false},{"filename":"/resources/shaders/vortex.fs","crunched":0,"start":67599059,"end":67599870,"audio":false},{"filename":"/resources/shaders/voucher.fs","crunched":0,"start":67599870,"end":67604699,"audio":false},{"filename":"/resources/sounds/ambientFire1.ogg","crunched":0,"start":67604699,"end":68083030,"audio":true},{"filename":"/resources/sounds/ambientFire2.ogg","crunched":0,"start":68083030,"end":68591527,"audio":true},{"filename":"/resources/sounds/ambientFire3.ogg","crunched":0,"start":68591527,"end":69095084,"audio":true},{"filename":"/resources/sounds/ambientOrgan1.ogg","crunched":0,"start":69095084,"end":69476037,"audio":true},{"filename":"/resources/sounds/button.ogg","crunched":0,"start":69476037,"end":69484170,"audio":true},{"filename":"/resources/sounds/cancel.ogg","crunched":0,"start":69484170,"end":69494250,"audio":true},{"filename":"/resources/sounds/card1.ogg","crunched":0,"start":69494250,"end":69508188,"audio":true},{"filename":"/resources/sounds/card3.ogg","crunched":0,"start":69508188,"end":69520060,"audio":true},{"filename":"/resources/sounds/cardFan2.ogg","crunched":0,"start":69520060,"end":69536529,"audio":true},{"filename":"/resources/sounds/cardSlide1.ogg","crunched":0,"start":69536529,"end":69547457,"audio":true},{"filename":"/resources/sounds/cardSlide2.ogg","crunched":0,"start":69547457,"end":69557340,"audio":true},{"filename":"/resources/sounds/chips1.ogg","crunched":0,"start":69557340,"end":69566324,"audio":true},{"filename":"/resources/sounds/chips2.ogg","crunched":0,"start":69566324,"end":69578441,"audio":true},{"filename":"/resources/sounds/coin1.ogg","crunched":0,"start":69578441,"end":69589750,"audio":true},{"filename":"/resources/sounds/coin2.ogg","crunched":0,"start":69589750,"end":69599476,"audio":true},{"filename":"/resources/sounds/coin3.ogg","crunched":0,"start":69599476,"end":69611139,"audio":true},{"filename":"/resources/sounds/coin4.ogg","crunched":0,"start":69611139,"end":69621664,"audio":true},{"filename":"/resources/sounds/coin5.ogg","crunched":0,"start":69621664,"end":69634766,"audio":true},{"filename":"/resources/sounds/coin6.ogg","crunched":0,"start":69634766,"end":69652817,"audio":true},{"filename":"/resources/sounds/coin7.ogg","crunched":0,"start":69652817,"end":69664132,"audio":true},{"filename":"/resources/sounds/crumple1.ogg","crunched":0,"start":69664132,"end":69678316,"audio":true},{"filename":"/resources/sounds/crumple2.ogg","crunched":0,"start":69678316,"end":69692652,"audio":true},{"filename":"/resources/sounds/crumple3.ogg","crunched":0,"start":69692652,"end":69705936,"audio":true},{"filename":"/resources/sounds/crumple4.ogg","crunched":0,"start":69705936,"end":69719068,"audio":true},{"filename":"/resources/sounds/crumple5.ogg","crunched":0,"start":69719068,"end":69732874,"audio":true},{"filename":"/resources/sounds/crumpleLong1.ogg","crunched":0,"start":69732874,"end":69784012,"audio":true},{"filename":"/resources/sounds/crumpleLong2.ogg","crunched":0,"start":69784012,"end":69838754,"audio":true},{"filename":"/resources/sounds/explosion1.ogg","crunched":0,"start":69838754,"end":69887180,"audio":true},{"filename":"/resources/sounds/explosion_buildup1.ogg","crunched":0,"start":69887180,"end":69919031,"audio":true},{"filename":"/resources/sounds/explosion_release1.ogg","crunched":0,"start":69919031,"end":69951029,"audio":true},{"filename":"/resources/sounds/foil1.ogg","crunched":0,"start":69951029,"end":69959795,"audio":true},{"filename":"/resources/sounds/foil2.ogg","crunched":0,"start":69959795,"end":69969337,"audio":true},{"filename":"/resources/sounds/generic1.ogg","crunched":0,"start":69969337,"end":69976472,"audio":true},{"filename":"/resources/sounds/glass1.ogg","crunched":0,"start":69976472,"end":69993426,"audio":true},{"filename":"/resources/sounds/glass2.ogg","crunched":0,"start":69993426,"end":70010223,"audio":true},{"filename":"/resources/sounds/glass3.ogg","crunched":0,"start":70010223,"end":70026795,"audio":true},{"filename":"/resources/sounds/glass4.ogg","crunched":0,"start":70026795,"end":70044299,"audio":true},{"filename":"/resources/sounds/glass5.ogg","crunched":0,"start":70044299,"end":70061434,"audio":true},{"filename":"/resources/sounds/glass6.ogg","crunched":0,"start":70061434,"end":70079479,"audio":true},{"filename":"/resources/sounds/gold_seal.ogg","crunched":0,"start":70079479,"end":70092763,"audio":true},{"filename":"/resources/sounds/gong.ogg","crunched":0,"start":70092763,"end":70110908,"audio":true},{"filename":"/resources/sounds/highlight1.ogg","crunched":0,"start":70110908,"end":70118095,"audio":true},{"filename":"/resources/sounds/highlight2.ogg","crunched":0,"start":70118095,"end":70131479,"audio":true},{"filename":"/resources/sounds/holo1.ogg","crunched":0,"start":70131479,"end":70144034,"audio":true},{"filename":"/resources/sounds/introPad1.ogg","crunched":0,"start":70144034,"end":70478052,"audio":true},{"filename":"/resources/sounds/magic_crumple.ogg","crunched":0,"start":70478052,"end":70564181,"audio":true},{"filename":"/resources/sounds/magic_crumple2.ogg","crunched":0,"start":70564181,"end":70599511,"audio":true},{"filename":"/resources/sounds/magic_crumple3.ogg","crunched":0,"start":70599511,"end":70623941,"audio":true},{"filename":"/resources/sounds/multhit1.ogg","crunched":0,"start":70623941,"end":70636023,"audio":true},{"filename":"/resources/sounds/multhit2.ogg","crunched":0,"start":70636023,"end":70650975,"audio":true},{"filename":"/resources/sounds/music1.ogg","crunched":0,"start":70650975,"end":73589717,"audio":true},{"filename":"/resources/sounds/music2.ogg","crunched":0,"start":73589717,"end":76204986,"audio":true},{"filename":"/resources/sounds/music3.ogg","crunched":0,"start":76204986,"end":78716044,"audio":true},{"filename":"/resources/sounds/music4.ogg","crunched":0,"start":78716044,"end":81524441,"audio":true},{"filename":"/resources/sounds/music5.ogg","crunched":0,"start":81524441,"end":84370269,"audio":true},{"filename":"/resources/sounds/negative.ogg","crunched":0,"start":84370269,"end":84383467,"audio":true},{"filename":"/resources/sounds/other1.ogg","crunched":0,"start":84383467,"end":84395615,"audio":true},{"filename":"/resources/sounds/paper1.ogg","crunched":0,"start":84395615,"end":84400887,"audio":true},{"filename":"/resources/sounds/polychrome1.ogg","crunched":0,"start":84400887,"end":84430908,"audio":true},{"filename":"/resources/sounds/slice1.ogg","crunched":0,"start":84430908,"end":84439405,"audio":true},{"filename":"/resources/sounds/splash_buildup.ogg","crunched":0,"start":84439405,"end":84778964,"audio":true},{"filename":"/resources/sounds/tarot1.ogg","crunched":0,"start":84778964,"end":84788085,"audio":true},{"filename":"/resources/sounds/tarot2.ogg","crunched":0,"start":84788085,"end":84798907,"audio":true},{"filename":"/resources/sounds/timpani.ogg","crunched":0,"start":84798907,"end":84813098,"audio":true},{"filename":"/resources/sounds/voice1.ogg","crunched":0,"start":84813098,"end":84820182,"audio":true},{"filename":"/resources/sounds/voice10.ogg","crunched":0,"start":84820182,"end":84827273,"audio":true},{"filename":"/resources/sounds/voice11.ogg","crunched":0,"start":84827273,"end":84834262,"audio":true},{"filename":"/resources/sounds/voice2.ogg","crunched":0,"start":84834262,"end":84841282,"audio":true},{"filename":"/resources/sounds/voice3.ogg","crunched":0,"start":84841282,"end":84848381,"audio":true},{"filename":"/resources/sounds/voice4.ogg","crunched":0,"start":84848381,"end":84855744,"audio":true},{"filename":"/resources/sounds/voice5.ogg","crunched":0,"start":84855744,"end":84862939,"audio":true},{"filename":"/resources/sounds/voice6.ogg","crunched":0,"start":84862939,"end":84870058,"audio":true},{"filename":"/resources/sounds/voice7.ogg","crunched":0,"start":84870058,"end":84877119,"audio":true},{"filename":"/resources/sounds/voice8.ogg","crunched":0,"start":84877119,"end":84884283,"audio":true},{"filename":"/resources/sounds/voice9.ogg","crunched":0,"start":84884283,"end":84891449,"audio":true},{"filename":"/resources/sounds/whoosh.ogg","crunched":0,"start":84891449,"end":84901361,"audio":true},{"filename":"/resources/sounds/whoosh1.ogg","crunched":0,"start":84901361,"end":84914263,"audio":true},{"filename":"/resources/sounds/whoosh2.ogg","crunched":0,"start":84914263,"end":84927111,"audio":true},{"filename":"/resources/sounds/whoosh_long.ogg","crunched":0,"start":84927111,"end":85041292,"audio":true},{"filename":"/resources/sounds/win.ogg","crunched":0,"start":85041292,"end":85077858,"audio":true},{"filename":"/resources/textures/1x/8BitDeck.png","crunched":0,"start":85077858,"end":85138997,"audio":false},{"filename":"/resources/textures/1x/8BitDeck_opt2.png","crunched":0,"start":85138997,"end":85211532,"audio":false},{"filename":"/resources/textures/1x/BlindChips.png","crunched":0,"start":85211532,"end":85391407,"audio":false},{"filename":"/resources/textures/1x/Enhancers.png","crunched":0,"start":85391407,"end":85470758,"audio":false},{"filename":"/resources/textures/1x/Jokers.png","crunched":0,"start":85470758,"end":86136009,"audio":false},{"filename":"/resources/textures/1x/ShopSignAnimation.png","crunched":0,"start":86136009,"end":86150165,"audio":false},{"filename":"/resources/textures/1x/Tarots.png","crunched":0,"start":86150165,"end":86281837,"audio":false},{"filename":"/resources/textures/1x/Vouchers.png","crunched":0,"start":86281837,"end":86375581,"audio":false},{"filename":"/resources/textures/1x/balatro.png","crunched":0,"start":86375581,"end":86419119,"audio":false},{"filename":"/resources/textures/1x/balatro_alt.png","crunched":0,"start":86419119,"end":86453939,"audio":false},{"filename":"/resources/textures/1x/boosters.png","crunched":0,"start":86453939,"end":86653736,"audio":false},{"filename":"/resources/textures/1x/chips.png","crunched":0,"start":86653736,"end":86660975,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AC_1.png","crunched":0,"start":86660975,"end":86669803,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AC_2.png","crunched":0,"start":86669803,"end":86678629,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AU_1.png","crunched":0,"start":86678629,"end":86685988,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AU_2.png","crunched":0,"start":86685988,"end":86695126,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_BUG_1.png","crunched":0,"start":86695126,"end":86705458,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_BUG_2.png","crunched":0,"start":86705458,"end":86717023,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_C7_1.png","crunched":0,"start":86717023,"end":86726325,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_C7_2.png","crunched":0,"start":86726325,"end":86735603,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CL_1.png","crunched":0,"start":86735603,"end":86744923,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CL_2.png","crunched":0,"start":86744923,"end":86753711,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CR_1.png","crunched":0,"start":86753711,"end":86762445,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CR_2.png","crunched":0,"start":86762445,"end":86771854,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CYP_1.png","crunched":0,"start":86771854,"end":86780613,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CYP_2.png","crunched":0,"start":86780613,"end":86789390,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_D2_1.png","crunched":0,"start":86789390,"end":86798119,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_D2_2.png","crunched":0,"start":86798119,"end":86806903,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DBD_1.png","crunched":0,"start":86806903,"end":86816029,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DBD_2.png","crunched":0,"start":86816029,"end":86825401,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DS_1.png","crunched":0,"start":86825401,"end":86833296,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DS_2.png","crunched":0,"start":86833296,"end":86841216,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DTD_1.png","crunched":0,"start":86841216,"end":86849246,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DTD_2.png","crunched":0,"start":86849246,"end":86857378,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_EG_1.png","crunched":0,"start":86857378,"end":86863221,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_EG_2.png","crunched":0,"start":86863221,"end":86869311,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_FO_1.png","crunched":0,"start":86869311,"end":86878637,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_FO_2.png","crunched":0,"start":86878637,"end":86888278,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_PC_1.png","crunched":0,"start":86888278,"end":86896430,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_PC_2.png","crunched":0,"start":86896430,"end":86904902,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_R_1.png","crunched":0,"start":86904902,"end":86916269,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_R_2.png","crunched":0,"start":86916269,"end":86928255,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SK_1.png","crunched":0,"start":86928255,"end":86938720,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SK_2.png","crunched":0,"start":86938720,"end":86949067,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STP_1.png","crunched":0,"start":86949067,"end":86957672,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STP_2.png","crunched":0,"start":86957672,"end":86966281,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STS_1.png","crunched":0,"start":86966281,"end":86975740,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STS_2.png","crunched":0,"start":86975740,"end":86985911,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SV_1.png","crunched":0,"start":86985911,"end":86995525,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SV_2.png","crunched":0,"start":86995525,"end":87005772,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TBoI_1.png","crunched":0,"start":87005772,"end":87013850,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TBoI_2.png","crunched":0,"start":87013850,"end":87021589,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TW_1.png","crunched":0,"start":87021589,"end":87030798,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TW_2.png","crunched":0,"start":87030798,"end":87039883,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_VS_1.png","crunched":0,"start":87039883,"end":87047345,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_VS_2.png","crunched":0,"start":87047345,"end":87056497,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_WF_1.png","crunched":0,"start":87056497,"end":87065105,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_WF_2.png","crunched":0,"start":87065105,"end":87075253,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_XR_1.png","crunched":0,"start":87075253,"end":87085062,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_XR_2.png","crunched":0,"start":87085062,"end":87094802,"audio":false},{"filename":"/resources/textures/1x/gamepad_ui.png","crunched":0,"start":87094802,"end":87135919,"audio":false},{"filename":"/resources/textures/1x/icons.png","crunched":0,"start":87135919,"end":87149431,"audio":false},{"filename":"/resources/textures/1x/localthunk-logo.png","crunched":0,"start":87149431,"end":87307251,"audio":false},{"filename":"/resources/textures/1x/playstack-logo.png","crunched":0,"start":87307251,"end":87481038,"audio":false},{"filename":"/resources/textures/1x/stickers.png","crunched":0,"start":87481038,"end":87490513,"audio":false},{"filename":"/resources/textures/1x/tags.png","crunched":0,"start":87490513,"end":87501306,"audio":false},{"filename":"/resources/textures/1x/ui_assets.png","crunched":0,"start":87501306,"end":87502901,"audio":false},{"filename":"/resources/textures/1x/ui_assets_opt2.png","crunched":0,"start":87502901,"end":87504481,"audio":false},{"filename":"/resources/textures/2x/8BitDeck.png","crunched":0,"start":87504481,"end":87664619,"audio":false},{"filename":"/resources/textures/2x/8BitDeck_opt2.png","crunched":0,"start":87664619,"end":87834280,"audio":false},{"filename":"/resources/textures/2x/BlindChips.png","crunched":0,"start":87834280,"end":88337446,"audio":false},{"filename":"/resources/textures/2x/Enhancers.png","crunched":0,"start":88337446,"end":88484488,"audio":false},{"filename":"/resources/textures/2x/Jokers.png","crunched":0,"start":88484488,"end":89875602,"audio":false},{"filename":"/resources/textures/2x/ShopSignAnimation.png","crunched":0,"start":89875602,"end":89911421,"audio":false},{"filename":"/resources/textures/2x/Tarots.png","crunched":0,"start":89911421,"end":90196728,"audio":false},{"filename":"/resources/textures/2x/Vouchers.png","crunched":0,"start":90196728,"end":90412732,"audio":false},{"filename":"/resources/textures/2x/balatro.png","crunched":0,"start":90412732,"end":90490547,"audio":false},{"filename":"/resources/textures/2x/balatro_alt.png","crunched":0,"start":90490547,"end":90557453,"audio":false},{"filename":"/resources/textures/2x/boosters.png","crunched":0,"start":90557453,"end":90892652,"audio":false},{"filename":"/resources/textures/2x/chips.png","crunched":0,"start":90892652,"end":90906318,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AC_1.png","crunched":0,"start":90906318,"end":90923633,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AC_2.png","crunched":0,"start":90923633,"end":90940985,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AU_1.png","crunched":0,"start":90940985,"end":90956677,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AU_2.png","crunched":0,"start":90956677,"end":90973834,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_BUG_1.png","crunched":0,"start":90973834,"end":90992808,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_BUG_2.png","crunched":0,"start":90992808,"end":91012969,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_C7_1.png","crunched":0,"start":91012969,"end":91030418,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_C7_2.png","crunched":0,"start":91030418,"end":91048156,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CL_1.png","crunched":0,"start":91048156,"end":91066076,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CL_2.png","crunched":0,"start":91066076,"end":91083107,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CR_1.png","crunched":0,"start":91083107,"end":91099964,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CR_2.png","crunched":0,"start":91099964,"end":91117415,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CYP_1.png","crunched":0,"start":91117415,"end":91135321,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CYP_2.png","crunched":0,"start":91135321,"end":91153170,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_D2_1.png","crunched":0,"start":91153170,"end":91170074,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_D2_2.png","crunched":0,"start":91170074,"end":91187032,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DBD_1.png","crunched":0,"start":91187032,"end":91204633,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DBD_2.png","crunched":0,"start":91204633,"end":91222439,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DS_1.png","crunched":0,"start":91222439,"end":91239054,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DS_2.png","crunched":0,"start":91239054,"end":91255696,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DTD_1.png","crunched":0,"start":91255696,"end":91271311,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DTD_2.png","crunched":0,"start":91271311,"end":91287083,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_EG_1.png","crunched":0,"start":91287083,"end":91300574,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_EG_2.png","crunched":0,"start":91300574,"end":91314412,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_FO_1.png","crunched":0,"start":91314412,"end":91332311,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_FO_2.png","crunched":0,"start":91332311,"end":91350649,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_PC_1.png","crunched":0,"start":91350649,"end":91367669,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_PC_2.png","crunched":0,"start":91367669,"end":91384712,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_R_1.png","crunched":0,"start":91384712,"end":91405320,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_R_2.png","crunched":0,"start":91405320,"end":91427132,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SK_1.png","crunched":0,"start":91427132,"end":91446746,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SK_2.png","crunched":0,"start":91446746,"end":91465416,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STP_1.png","crunched":0,"start":91465416,"end":91482375,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STP_2.png","crunched":0,"start":91482375,"end":91499372,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STS_1.png","crunched":0,"start":91499372,"end":91517426,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STS_2.png","crunched":0,"start":91517426,"end":91536714,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SV_1.png","crunched":0,"start":91536714,"end":91554346,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SV_2.png","crunched":0,"start":91554346,"end":91572618,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TBoI_1.png","crunched":0,"start":91572618,"end":91589024,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TBoI_2.png","crunched":0,"start":91589024,"end":91605408,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TW_1.png","crunched":0,"start":91605408,"end":91622620,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TW_2.png","crunched":0,"start":91622620,"end":91639812,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_VS_1.png","crunched":0,"start":91639812,"end":91655351,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_VS_2.png","crunched":0,"start":91655351,"end":91672573,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_WF_1.png","crunched":0,"start":91672573,"end":91690108,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_WF_2.png","crunched":0,"start":91690108,"end":91709051,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_XR_1.png","crunched":0,"start":91709051,"end":91727689,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_XR_2.png","crunched":0,"start":91727689,"end":91745407,"audio":false},{"filename":"/resources/textures/2x/gamepad_ui.png","crunched":0,"start":91745407,"end":91863226,"audio":false},{"filename":"/resources/textures/2x/icons.png","crunched":0,"start":91863226,"end":91895499,"audio":false},{"filename":"/resources/textures/2x/localthunk-logo.png","crunched":0,"start":91895499,"end":92396249,"audio":false},{"filename":"/resources/textures/2x/playstack-logo.png","crunched":0,"start":92396249,"end":92854833,"audio":false},{"filename":"/resources/textures/2x/stickers.png","crunched":0,"start":92854833,"end":92882791,"audio":false},{"filename":"/resources/textures/2x/tags.png","crunched":0,"start":92882791,"end":92903264,"audio":false},{"filename":"/resources/textures/2x/ui_assets.png","crunched":0,"start":92903264,"end":92906699,"audio":false},{"filename":"/resources/textures/2x/ui_assets_opt2.png","crunched":0,"start":92906699,"end":92910134,"audio":false},{"filename":"/resources/textures/README.txt","crunched":0,"start":92910134,"end":92910563,"audio":false},{"filename":"/tag.lua","crunched":0,"start":92910563,"end":92935702,"audio":false},{"filename":"/version.jkr","crunched":0,"start":92935702,"end":92935745,"audio":false}]});
})();
