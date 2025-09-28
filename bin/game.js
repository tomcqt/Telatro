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
  loadPackage({"package_uuid":"169bc44d-1606-417c-ad53-1c801f5dabd9","remote_package_size":92936494,"files":[{"filename":"/back.lua","crunched":0,"start":0,"end":12555,"audio":false},{"filename":"/blind.lua","crunched":0,"start":12555,"end":40089,"audio":false},{"filename":"/card.lua","crunched":0,"start":40089,"end":282640,"audio":false},{"filename":"/card_character.lua","crunched":0,"start":282640,"end":287998,"audio":false},{"filename":"/cardarea.lua","crunched":0,"start":287998,"end":320080,"audio":false},{"filename":"/challenges.lua","crunched":0,"start":320080,"end":344012,"audio":false},{"filename":"/conf.lua","crunched":0,"start":344012,"end":344222,"audio":false},{"filename":"/engine/animatedsprite.lua","crunched":0,"start":344222,"end":347494,"audio":false},{"filename":"/engine/controller.lua","crunched":0,"start":347494,"end":408148,"audio":false},{"filename":"/engine/event.lua","crunched":0,"start":408148,"end":415182,"audio":false},{"filename":"/engine/http_manager.lua","crunched":0,"start":415182,"end":415852,"audio":false},{"filename":"/engine/moveable.lua","crunched":0,"start":415852,"end":436383,"audio":false},{"filename":"/engine/node.lua","crunched":0,"start":436383,"end":452100,"audio":false},{"filename":"/engine/object.lua","crunched":0,"start":452100,"end":452766,"audio":false},{"filename":"/engine/particles.lua","crunched":0,"start":452766,"end":459361,"audio":false},{"filename":"/engine/profile.lua","crunched":0,"start":459361,"end":463934,"audio":false},{"filename":"/engine/save_manager.lua","crunched":0,"start":463934,"end":467728,"audio":false},{"filename":"/engine/sound_manager.lua","crunched":0,"start":467728,"end":474656,"audio":false},{"filename":"/engine/sprite.lua","crunched":0,"start":474656,"end":482622,"audio":false},{"filename":"/engine/string_packer.lua","crunched":0,"start":482622,"end":485402,"audio":false},{"filename":"/engine/text.lua","crunched":0,"start":485402,"end":500358,"audio":false},{"filename":"/engine/ui.lua","crunched":0,"start":500358,"end":545655,"audio":false},{"filename":"/functions/UI_definitions.lua","crunched":0,"start":545655,"end":897898,"audio":false},{"filename":"/functions/button_callbacks.lua","crunched":0,"start":897898,"end":1015393,"audio":false},{"filename":"/functions/common_events.lua","crunched":0,"start":1015393,"end":1146547,"audio":false},{"filename":"/functions/misc_functions.lua","crunched":0,"start":1146547,"end":1220114,"audio":false},{"filename":"/functions/state_events.lua","crunched":0,"start":1220114,"end":1296076,"audio":false},{"filename":"/functions/test_functions.lua","crunched":0,"start":1296076,"end":1304225,"audio":false},{"filename":"/game.lua","crunched":0,"start":1304225,"end":1541504,"audio":false},{"filename":"/globals.lua","crunched":0,"start":1541504,"end":1558206,"audio":false},{"filename":"/localization/de.lua","crunched":0,"start":1558206,"end":1712887,"audio":false},{"filename":"/localization/en-us.lua","crunched":0,"start":1712887,"end":1859573,"audio":false},{"filename":"/localization/es_419.lua","crunched":0,"start":1859573,"end":2013135,"audio":false},{"filename":"/localization/es_ES.lua","crunched":0,"start":2013135,"end":2166805,"audio":false},{"filename":"/localization/fr.lua","crunched":0,"start":2166805,"end":2324355,"audio":false},{"filename":"/localization/id.lua","crunched":0,"start":2324355,"end":2476012,"audio":false},{"filename":"/localization/it.lua","crunched":0,"start":2476012,"end":2627878,"audio":false},{"filename":"/localization/ja.lua","crunched":0,"start":2627878,"end":2796275,"audio":false},{"filename":"/localization/ko.lua","crunched":0,"start":2796275,"end":2956348,"audio":false},{"filename":"/localization/nl.lua","crunched":0,"start":2956348,"end":3109119,"audio":false},{"filename":"/localization/pl.lua","crunched":0,"start":3109119,"end":3264005,"audio":false},{"filename":"/localization/pt_BR.lua","crunched":0,"start":3264005,"end":3417387,"audio":false},{"filename":"/localization/ru.lua","crunched":0,"start":3417387,"end":3599258,"audio":false},{"filename":"/localization/zh_CN.lua","crunched":0,"start":3599258,"end":3746665,"audio":false},{"filename":"/localization/zh_TW.lua","crunched":0,"start":3746665,"end":3893707,"audio":false},{"filename":"/main.lua","crunched":0,"start":3893707,"end":3905720,"audio":false},{"filename":"/resources/fonts/GoNotoCJKCore.ttf","crunched":0,"start":3905720,"end":22405692,"audio":false},{"filename":"/resources/fonts/GoNotoCurrent-Bold.ttf","crunched":0,"start":22405692,"end":36939736,"audio":false},{"filename":"/resources/fonts/NotoSans-Bold.ttf","crunched":0,"start":36939736,"end":37522340,"audio":false},{"filename":"/resources/fonts/NotoSansJP-Bold.ttf","crunched":0,"start":37522340,"end":43250168,"audio":false},{"filename":"/resources/fonts/NotoSansKR-Bold.ttf","crunched":0,"start":43250168,"end":49440992,"audio":false},{"filename":"/resources/fonts/NotoSansSC-Bold.ttf","crunched":0,"start":49440992,"end":59991108,"audio":false},{"filename":"/resources/fonts/NotoSansTC-Bold.ttf","crunched":0,"start":59991108,"end":67096420,"audio":false},{"filename":"/resources/fonts/m6x11plus.ttf","crunched":0,"start":67096420,"end":67131485,"audio":false},{"filename":"/resources/gamecontrollerdb.txt","crunched":0,"start":67131485,"end":67529309,"audio":false},{"filename":"/resources/shaders/CRT.fs","crunched":0,"start":67529309,"end":67536579,"audio":false},{"filename":"/resources/shaders/background.fs","crunched":0,"start":67536579,"end":67539099,"audio":false},{"filename":"/resources/shaders/booster.fs","crunched":0,"start":67539099,"end":67544422,"audio":false},{"filename":"/resources/shaders/debuff.fs","crunched":0,"start":67544422,"end":67549586,"audio":false},{"filename":"/resources/shaders/dissolve.fs","crunched":0,"start":67549586,"end":67553855,"audio":false},{"filename":"/resources/shaders/flame.fs","crunched":0,"start":67553855,"end":67556704,"audio":false},{"filename":"/resources/shaders/flash.fs","crunched":0,"start":67556704,"end":67557605,"audio":false},{"filename":"/resources/shaders/foil.fs","crunched":0,"start":67557605,"end":67563540,"audio":false},{"filename":"/resources/shaders/gold_seal.fs","crunched":0,"start":67563540,"end":67564341,"audio":false},{"filename":"/resources/shaders/holo.fs","crunched":0,"start":67564341,"end":67570348,"audio":false},{"filename":"/resources/shaders/hologram.fs","crunched":0,"start":67570348,"end":67576110,"audio":false},{"filename":"/resources/shaders/negative.fs","crunched":0,"start":67576110,"end":67581004,"audio":false},{"filename":"/resources/shaders/negative_shine.fs","crunched":0,"start":67581004,"end":67585914,"audio":false},{"filename":"/resources/shaders/played.fs","crunched":0,"start":67585914,"end":67590704,"audio":false},{"filename":"/resources/shaders/polychrome.fs","crunched":0,"start":67590704,"end":67596530,"audio":false},{"filename":"/resources/shaders/skew.fs","crunched":0,"start":67596530,"end":67597201,"audio":false},{"filename":"/resources/shaders/splash.fs","crunched":0,"start":67597201,"end":67599808,"audio":false},{"filename":"/resources/shaders/vortex.fs","crunched":0,"start":67599808,"end":67600619,"audio":false},{"filename":"/resources/shaders/voucher.fs","crunched":0,"start":67600619,"end":67605448,"audio":false},{"filename":"/resources/sounds/ambientFire1.ogg","crunched":0,"start":67605448,"end":68083779,"audio":true},{"filename":"/resources/sounds/ambientFire2.ogg","crunched":0,"start":68083779,"end":68592276,"audio":true},{"filename":"/resources/sounds/ambientFire3.ogg","crunched":0,"start":68592276,"end":69095833,"audio":true},{"filename":"/resources/sounds/ambientOrgan1.ogg","crunched":0,"start":69095833,"end":69476786,"audio":true},{"filename":"/resources/sounds/button.ogg","crunched":0,"start":69476786,"end":69484919,"audio":true},{"filename":"/resources/sounds/cancel.ogg","crunched":0,"start":69484919,"end":69494999,"audio":true},{"filename":"/resources/sounds/card1.ogg","crunched":0,"start":69494999,"end":69508937,"audio":true},{"filename":"/resources/sounds/card3.ogg","crunched":0,"start":69508937,"end":69520809,"audio":true},{"filename":"/resources/sounds/cardFan2.ogg","crunched":0,"start":69520809,"end":69537278,"audio":true},{"filename":"/resources/sounds/cardSlide1.ogg","crunched":0,"start":69537278,"end":69548206,"audio":true},{"filename":"/resources/sounds/cardSlide2.ogg","crunched":0,"start":69548206,"end":69558089,"audio":true},{"filename":"/resources/sounds/chips1.ogg","crunched":0,"start":69558089,"end":69567073,"audio":true},{"filename":"/resources/sounds/chips2.ogg","crunched":0,"start":69567073,"end":69579190,"audio":true},{"filename":"/resources/sounds/coin1.ogg","crunched":0,"start":69579190,"end":69590499,"audio":true},{"filename":"/resources/sounds/coin2.ogg","crunched":0,"start":69590499,"end":69600225,"audio":true},{"filename":"/resources/sounds/coin3.ogg","crunched":0,"start":69600225,"end":69611888,"audio":true},{"filename":"/resources/sounds/coin4.ogg","crunched":0,"start":69611888,"end":69622413,"audio":true},{"filename":"/resources/sounds/coin5.ogg","crunched":0,"start":69622413,"end":69635515,"audio":true},{"filename":"/resources/sounds/coin6.ogg","crunched":0,"start":69635515,"end":69653566,"audio":true},{"filename":"/resources/sounds/coin7.ogg","crunched":0,"start":69653566,"end":69664881,"audio":true},{"filename":"/resources/sounds/crumple1.ogg","crunched":0,"start":69664881,"end":69679065,"audio":true},{"filename":"/resources/sounds/crumple2.ogg","crunched":0,"start":69679065,"end":69693401,"audio":true},{"filename":"/resources/sounds/crumple3.ogg","crunched":0,"start":69693401,"end":69706685,"audio":true},{"filename":"/resources/sounds/crumple4.ogg","crunched":0,"start":69706685,"end":69719817,"audio":true},{"filename":"/resources/sounds/crumple5.ogg","crunched":0,"start":69719817,"end":69733623,"audio":true},{"filename":"/resources/sounds/crumpleLong1.ogg","crunched":0,"start":69733623,"end":69784761,"audio":true},{"filename":"/resources/sounds/crumpleLong2.ogg","crunched":0,"start":69784761,"end":69839503,"audio":true},{"filename":"/resources/sounds/explosion1.ogg","crunched":0,"start":69839503,"end":69887929,"audio":true},{"filename":"/resources/sounds/explosion_buildup1.ogg","crunched":0,"start":69887929,"end":69919780,"audio":true},{"filename":"/resources/sounds/explosion_release1.ogg","crunched":0,"start":69919780,"end":69951778,"audio":true},{"filename":"/resources/sounds/foil1.ogg","crunched":0,"start":69951778,"end":69960544,"audio":true},{"filename":"/resources/sounds/foil2.ogg","crunched":0,"start":69960544,"end":69970086,"audio":true},{"filename":"/resources/sounds/generic1.ogg","crunched":0,"start":69970086,"end":69977221,"audio":true},{"filename":"/resources/sounds/glass1.ogg","crunched":0,"start":69977221,"end":69994175,"audio":true},{"filename":"/resources/sounds/glass2.ogg","crunched":0,"start":69994175,"end":70010972,"audio":true},{"filename":"/resources/sounds/glass3.ogg","crunched":0,"start":70010972,"end":70027544,"audio":true},{"filename":"/resources/sounds/glass4.ogg","crunched":0,"start":70027544,"end":70045048,"audio":true},{"filename":"/resources/sounds/glass5.ogg","crunched":0,"start":70045048,"end":70062183,"audio":true},{"filename":"/resources/sounds/glass6.ogg","crunched":0,"start":70062183,"end":70080228,"audio":true},{"filename":"/resources/sounds/gold_seal.ogg","crunched":0,"start":70080228,"end":70093512,"audio":true},{"filename":"/resources/sounds/gong.ogg","crunched":0,"start":70093512,"end":70111657,"audio":true},{"filename":"/resources/sounds/highlight1.ogg","crunched":0,"start":70111657,"end":70118844,"audio":true},{"filename":"/resources/sounds/highlight2.ogg","crunched":0,"start":70118844,"end":70132228,"audio":true},{"filename":"/resources/sounds/holo1.ogg","crunched":0,"start":70132228,"end":70144783,"audio":true},{"filename":"/resources/sounds/introPad1.ogg","crunched":0,"start":70144783,"end":70478801,"audio":true},{"filename":"/resources/sounds/magic_crumple.ogg","crunched":0,"start":70478801,"end":70564930,"audio":true},{"filename":"/resources/sounds/magic_crumple2.ogg","crunched":0,"start":70564930,"end":70600260,"audio":true},{"filename":"/resources/sounds/magic_crumple3.ogg","crunched":0,"start":70600260,"end":70624690,"audio":true},{"filename":"/resources/sounds/multhit1.ogg","crunched":0,"start":70624690,"end":70636772,"audio":true},{"filename":"/resources/sounds/multhit2.ogg","crunched":0,"start":70636772,"end":70651724,"audio":true},{"filename":"/resources/sounds/music1.ogg","crunched":0,"start":70651724,"end":73590466,"audio":true},{"filename":"/resources/sounds/music2.ogg","crunched":0,"start":73590466,"end":76205735,"audio":true},{"filename":"/resources/sounds/music3.ogg","crunched":0,"start":76205735,"end":78716793,"audio":true},{"filename":"/resources/sounds/music4.ogg","crunched":0,"start":78716793,"end":81525190,"audio":true},{"filename":"/resources/sounds/music5.ogg","crunched":0,"start":81525190,"end":84371018,"audio":true},{"filename":"/resources/sounds/negative.ogg","crunched":0,"start":84371018,"end":84384216,"audio":true},{"filename":"/resources/sounds/other1.ogg","crunched":0,"start":84384216,"end":84396364,"audio":true},{"filename":"/resources/sounds/paper1.ogg","crunched":0,"start":84396364,"end":84401636,"audio":true},{"filename":"/resources/sounds/polychrome1.ogg","crunched":0,"start":84401636,"end":84431657,"audio":true},{"filename":"/resources/sounds/slice1.ogg","crunched":0,"start":84431657,"end":84440154,"audio":true},{"filename":"/resources/sounds/splash_buildup.ogg","crunched":0,"start":84440154,"end":84779713,"audio":true},{"filename":"/resources/sounds/tarot1.ogg","crunched":0,"start":84779713,"end":84788834,"audio":true},{"filename":"/resources/sounds/tarot2.ogg","crunched":0,"start":84788834,"end":84799656,"audio":true},{"filename":"/resources/sounds/timpani.ogg","crunched":0,"start":84799656,"end":84813847,"audio":true},{"filename":"/resources/sounds/voice1.ogg","crunched":0,"start":84813847,"end":84820931,"audio":true},{"filename":"/resources/sounds/voice10.ogg","crunched":0,"start":84820931,"end":84828022,"audio":true},{"filename":"/resources/sounds/voice11.ogg","crunched":0,"start":84828022,"end":84835011,"audio":true},{"filename":"/resources/sounds/voice2.ogg","crunched":0,"start":84835011,"end":84842031,"audio":true},{"filename":"/resources/sounds/voice3.ogg","crunched":0,"start":84842031,"end":84849130,"audio":true},{"filename":"/resources/sounds/voice4.ogg","crunched":0,"start":84849130,"end":84856493,"audio":true},{"filename":"/resources/sounds/voice5.ogg","crunched":0,"start":84856493,"end":84863688,"audio":true},{"filename":"/resources/sounds/voice6.ogg","crunched":0,"start":84863688,"end":84870807,"audio":true},{"filename":"/resources/sounds/voice7.ogg","crunched":0,"start":84870807,"end":84877868,"audio":true},{"filename":"/resources/sounds/voice8.ogg","crunched":0,"start":84877868,"end":84885032,"audio":true},{"filename":"/resources/sounds/voice9.ogg","crunched":0,"start":84885032,"end":84892198,"audio":true},{"filename":"/resources/sounds/whoosh.ogg","crunched":0,"start":84892198,"end":84902110,"audio":true},{"filename":"/resources/sounds/whoosh1.ogg","crunched":0,"start":84902110,"end":84915012,"audio":true},{"filename":"/resources/sounds/whoosh2.ogg","crunched":0,"start":84915012,"end":84927860,"audio":true},{"filename":"/resources/sounds/whoosh_long.ogg","crunched":0,"start":84927860,"end":85042041,"audio":true},{"filename":"/resources/sounds/win.ogg","crunched":0,"start":85042041,"end":85078607,"audio":true},{"filename":"/resources/textures/1x/8BitDeck.png","crunched":0,"start":85078607,"end":85139746,"audio":false},{"filename":"/resources/textures/1x/8BitDeck_opt2.png","crunched":0,"start":85139746,"end":85212281,"audio":false},{"filename":"/resources/textures/1x/BlindChips.png","crunched":0,"start":85212281,"end":85392156,"audio":false},{"filename":"/resources/textures/1x/Enhancers.png","crunched":0,"start":85392156,"end":85471507,"audio":false},{"filename":"/resources/textures/1x/Jokers.png","crunched":0,"start":85471507,"end":86136758,"audio":false},{"filename":"/resources/textures/1x/ShopSignAnimation.png","crunched":0,"start":86136758,"end":86150914,"audio":false},{"filename":"/resources/textures/1x/Tarots.png","crunched":0,"start":86150914,"end":86282586,"audio":false},{"filename":"/resources/textures/1x/Vouchers.png","crunched":0,"start":86282586,"end":86376330,"audio":false},{"filename":"/resources/textures/1x/balatro.png","crunched":0,"start":86376330,"end":86419868,"audio":false},{"filename":"/resources/textures/1x/balatro_alt.png","crunched":0,"start":86419868,"end":86454688,"audio":false},{"filename":"/resources/textures/1x/boosters.png","crunched":0,"start":86454688,"end":86654485,"audio":false},{"filename":"/resources/textures/1x/chips.png","crunched":0,"start":86654485,"end":86661724,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AC_1.png","crunched":0,"start":86661724,"end":86670552,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AC_2.png","crunched":0,"start":86670552,"end":86679378,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AU_1.png","crunched":0,"start":86679378,"end":86686737,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AU_2.png","crunched":0,"start":86686737,"end":86695875,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_BUG_1.png","crunched":0,"start":86695875,"end":86706207,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_BUG_2.png","crunched":0,"start":86706207,"end":86717772,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_C7_1.png","crunched":0,"start":86717772,"end":86727074,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_C7_2.png","crunched":0,"start":86727074,"end":86736352,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CL_1.png","crunched":0,"start":86736352,"end":86745672,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CL_2.png","crunched":0,"start":86745672,"end":86754460,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CR_1.png","crunched":0,"start":86754460,"end":86763194,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CR_2.png","crunched":0,"start":86763194,"end":86772603,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CYP_1.png","crunched":0,"start":86772603,"end":86781362,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CYP_2.png","crunched":0,"start":86781362,"end":86790139,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_D2_1.png","crunched":0,"start":86790139,"end":86798868,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_D2_2.png","crunched":0,"start":86798868,"end":86807652,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DBD_1.png","crunched":0,"start":86807652,"end":86816778,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DBD_2.png","crunched":0,"start":86816778,"end":86826150,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DS_1.png","crunched":0,"start":86826150,"end":86834045,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DS_2.png","crunched":0,"start":86834045,"end":86841965,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DTD_1.png","crunched":0,"start":86841965,"end":86849995,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DTD_2.png","crunched":0,"start":86849995,"end":86858127,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_EG_1.png","crunched":0,"start":86858127,"end":86863970,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_EG_2.png","crunched":0,"start":86863970,"end":86870060,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_FO_1.png","crunched":0,"start":86870060,"end":86879386,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_FO_2.png","crunched":0,"start":86879386,"end":86889027,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_PC_1.png","crunched":0,"start":86889027,"end":86897179,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_PC_2.png","crunched":0,"start":86897179,"end":86905651,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_R_1.png","crunched":0,"start":86905651,"end":86917018,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_R_2.png","crunched":0,"start":86917018,"end":86929004,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SK_1.png","crunched":0,"start":86929004,"end":86939469,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SK_2.png","crunched":0,"start":86939469,"end":86949816,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STP_1.png","crunched":0,"start":86949816,"end":86958421,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STP_2.png","crunched":0,"start":86958421,"end":86967030,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STS_1.png","crunched":0,"start":86967030,"end":86976489,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STS_2.png","crunched":0,"start":86976489,"end":86986660,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SV_1.png","crunched":0,"start":86986660,"end":86996274,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SV_2.png","crunched":0,"start":86996274,"end":87006521,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TBoI_1.png","crunched":0,"start":87006521,"end":87014599,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TBoI_2.png","crunched":0,"start":87014599,"end":87022338,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TW_1.png","crunched":0,"start":87022338,"end":87031547,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TW_2.png","crunched":0,"start":87031547,"end":87040632,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_VS_1.png","crunched":0,"start":87040632,"end":87048094,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_VS_2.png","crunched":0,"start":87048094,"end":87057246,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_WF_1.png","crunched":0,"start":87057246,"end":87065854,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_WF_2.png","crunched":0,"start":87065854,"end":87076002,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_XR_1.png","crunched":0,"start":87076002,"end":87085811,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_XR_2.png","crunched":0,"start":87085811,"end":87095551,"audio":false},{"filename":"/resources/textures/1x/gamepad_ui.png","crunched":0,"start":87095551,"end":87136668,"audio":false},{"filename":"/resources/textures/1x/icons.png","crunched":0,"start":87136668,"end":87150180,"audio":false},{"filename":"/resources/textures/1x/localthunk-logo.png","crunched":0,"start":87150180,"end":87308000,"audio":false},{"filename":"/resources/textures/1x/playstack-logo.png","crunched":0,"start":87308000,"end":87481787,"audio":false},{"filename":"/resources/textures/1x/stickers.png","crunched":0,"start":87481787,"end":87491262,"audio":false},{"filename":"/resources/textures/1x/tags.png","crunched":0,"start":87491262,"end":87502055,"audio":false},{"filename":"/resources/textures/1x/ui_assets.png","crunched":0,"start":87502055,"end":87503650,"audio":false},{"filename":"/resources/textures/1x/ui_assets_opt2.png","crunched":0,"start":87503650,"end":87505230,"audio":false},{"filename":"/resources/textures/2x/8BitDeck.png","crunched":0,"start":87505230,"end":87665368,"audio":false},{"filename":"/resources/textures/2x/8BitDeck_opt2.png","crunched":0,"start":87665368,"end":87835029,"audio":false},{"filename":"/resources/textures/2x/BlindChips.png","crunched":0,"start":87835029,"end":88338195,"audio":false},{"filename":"/resources/textures/2x/Enhancers.png","crunched":0,"start":88338195,"end":88485237,"audio":false},{"filename":"/resources/textures/2x/Jokers.png","crunched":0,"start":88485237,"end":89876351,"audio":false},{"filename":"/resources/textures/2x/ShopSignAnimation.png","crunched":0,"start":89876351,"end":89912170,"audio":false},{"filename":"/resources/textures/2x/Tarots.png","crunched":0,"start":89912170,"end":90197477,"audio":false},{"filename":"/resources/textures/2x/Vouchers.png","crunched":0,"start":90197477,"end":90413481,"audio":false},{"filename":"/resources/textures/2x/balatro.png","crunched":0,"start":90413481,"end":90491296,"audio":false},{"filename":"/resources/textures/2x/balatro_alt.png","crunched":0,"start":90491296,"end":90558202,"audio":false},{"filename":"/resources/textures/2x/boosters.png","crunched":0,"start":90558202,"end":90893401,"audio":false},{"filename":"/resources/textures/2x/chips.png","crunched":0,"start":90893401,"end":90907067,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AC_1.png","crunched":0,"start":90907067,"end":90924382,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AC_2.png","crunched":0,"start":90924382,"end":90941734,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AU_1.png","crunched":0,"start":90941734,"end":90957426,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AU_2.png","crunched":0,"start":90957426,"end":90974583,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_BUG_1.png","crunched":0,"start":90974583,"end":90993557,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_BUG_2.png","crunched":0,"start":90993557,"end":91013718,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_C7_1.png","crunched":0,"start":91013718,"end":91031167,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_C7_2.png","crunched":0,"start":91031167,"end":91048905,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CL_1.png","crunched":0,"start":91048905,"end":91066825,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CL_2.png","crunched":0,"start":91066825,"end":91083856,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CR_1.png","crunched":0,"start":91083856,"end":91100713,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CR_2.png","crunched":0,"start":91100713,"end":91118164,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CYP_1.png","crunched":0,"start":91118164,"end":91136070,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CYP_2.png","crunched":0,"start":91136070,"end":91153919,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_D2_1.png","crunched":0,"start":91153919,"end":91170823,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_D2_2.png","crunched":0,"start":91170823,"end":91187781,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DBD_1.png","crunched":0,"start":91187781,"end":91205382,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DBD_2.png","crunched":0,"start":91205382,"end":91223188,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DS_1.png","crunched":0,"start":91223188,"end":91239803,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DS_2.png","crunched":0,"start":91239803,"end":91256445,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DTD_1.png","crunched":0,"start":91256445,"end":91272060,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DTD_2.png","crunched":0,"start":91272060,"end":91287832,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_EG_1.png","crunched":0,"start":91287832,"end":91301323,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_EG_2.png","crunched":0,"start":91301323,"end":91315161,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_FO_1.png","crunched":0,"start":91315161,"end":91333060,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_FO_2.png","crunched":0,"start":91333060,"end":91351398,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_PC_1.png","crunched":0,"start":91351398,"end":91368418,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_PC_2.png","crunched":0,"start":91368418,"end":91385461,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_R_1.png","crunched":0,"start":91385461,"end":91406069,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_R_2.png","crunched":0,"start":91406069,"end":91427881,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SK_1.png","crunched":0,"start":91427881,"end":91447495,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SK_2.png","crunched":0,"start":91447495,"end":91466165,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STP_1.png","crunched":0,"start":91466165,"end":91483124,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STP_2.png","crunched":0,"start":91483124,"end":91500121,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STS_1.png","crunched":0,"start":91500121,"end":91518175,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STS_2.png","crunched":0,"start":91518175,"end":91537463,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SV_1.png","crunched":0,"start":91537463,"end":91555095,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SV_2.png","crunched":0,"start":91555095,"end":91573367,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TBoI_1.png","crunched":0,"start":91573367,"end":91589773,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TBoI_2.png","crunched":0,"start":91589773,"end":91606157,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TW_1.png","crunched":0,"start":91606157,"end":91623369,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TW_2.png","crunched":0,"start":91623369,"end":91640561,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_VS_1.png","crunched":0,"start":91640561,"end":91656100,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_VS_2.png","crunched":0,"start":91656100,"end":91673322,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_WF_1.png","crunched":0,"start":91673322,"end":91690857,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_WF_2.png","crunched":0,"start":91690857,"end":91709800,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_XR_1.png","crunched":0,"start":91709800,"end":91728438,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_XR_2.png","crunched":0,"start":91728438,"end":91746156,"audio":false},{"filename":"/resources/textures/2x/gamepad_ui.png","crunched":0,"start":91746156,"end":91863975,"audio":false},{"filename":"/resources/textures/2x/icons.png","crunched":0,"start":91863975,"end":91896248,"audio":false},{"filename":"/resources/textures/2x/localthunk-logo.png","crunched":0,"start":91896248,"end":92396998,"audio":false},{"filename":"/resources/textures/2x/playstack-logo.png","crunched":0,"start":92396998,"end":92855582,"audio":false},{"filename":"/resources/textures/2x/stickers.png","crunched":0,"start":92855582,"end":92883540,"audio":false},{"filename":"/resources/textures/2x/tags.png","crunched":0,"start":92883540,"end":92904013,"audio":false},{"filename":"/resources/textures/2x/ui_assets.png","crunched":0,"start":92904013,"end":92907448,"audio":false},{"filename":"/resources/textures/2x/ui_assets_opt2.png","crunched":0,"start":92907448,"end":92910883,"audio":false},{"filename":"/resources/textures/README.txt","crunched":0,"start":92910883,"end":92911312,"audio":false},{"filename":"/tag.lua","crunched":0,"start":92911312,"end":92936451,"audio":false},{"filename":"/version.jkr","crunched":0,"start":92936451,"end":92936494,"audio":false}]});
})();
