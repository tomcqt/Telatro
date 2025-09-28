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
  loadPackage({"package_uuid":"5ab7b770-f74e-49d0-8efa-f313f3e55f77","remote_package_size":92936542,"files":[{"filename":"/back.lua","crunched":0,"start":0,"end":12555,"audio":false},{"filename":"/blind.lua","crunched":0,"start":12555,"end":40089,"audio":false},{"filename":"/card.lua","crunched":0,"start":40089,"end":282640,"audio":false},{"filename":"/card_character.lua","crunched":0,"start":282640,"end":287998,"audio":false},{"filename":"/cardarea.lua","crunched":0,"start":287998,"end":320080,"audio":false},{"filename":"/challenges.lua","crunched":0,"start":320080,"end":344012,"audio":false},{"filename":"/conf.lua","crunched":0,"start":344012,"end":344222,"audio":false},{"filename":"/engine/animatedsprite.lua","crunched":0,"start":344222,"end":347494,"audio":false},{"filename":"/engine/controller.lua","crunched":0,"start":347494,"end":408148,"audio":false},{"filename":"/engine/event.lua","crunched":0,"start":408148,"end":415182,"audio":false},{"filename":"/engine/http_manager.lua","crunched":0,"start":415182,"end":415852,"audio":false},{"filename":"/engine/moveable.lua","crunched":0,"start":415852,"end":436383,"audio":false},{"filename":"/engine/node.lua","crunched":0,"start":436383,"end":452100,"audio":false},{"filename":"/engine/object.lua","crunched":0,"start":452100,"end":452766,"audio":false},{"filename":"/engine/particles.lua","crunched":0,"start":452766,"end":459361,"audio":false},{"filename":"/engine/profile.lua","crunched":0,"start":459361,"end":463934,"audio":false},{"filename":"/engine/save_manager.lua","crunched":0,"start":463934,"end":467728,"audio":false},{"filename":"/engine/sound_manager.lua","crunched":0,"start":467728,"end":474656,"audio":false},{"filename":"/engine/sprite.lua","crunched":0,"start":474656,"end":482622,"audio":false},{"filename":"/engine/string_packer.lua","crunched":0,"start":482622,"end":485402,"audio":false},{"filename":"/engine/text.lua","crunched":0,"start":485402,"end":500358,"audio":false},{"filename":"/engine/ui.lua","crunched":0,"start":500358,"end":545655,"audio":false},{"filename":"/functions/UI_definitions.lua","crunched":0,"start":545655,"end":897898,"audio":false},{"filename":"/functions/button_callbacks.lua","crunched":0,"start":897898,"end":1015393,"audio":false},{"filename":"/functions/common_events.lua","crunched":0,"start":1015393,"end":1146547,"audio":false},{"filename":"/functions/misc_functions.lua","crunched":0,"start":1146547,"end":1220114,"audio":false},{"filename":"/functions/state_events.lua","crunched":0,"start":1220114,"end":1296076,"audio":false},{"filename":"/functions/test_functions.lua","crunched":0,"start":1296076,"end":1304225,"audio":false},{"filename":"/game.lua","crunched":0,"start":1304225,"end":1541564,"audio":false},{"filename":"/globals.lua","crunched":0,"start":1541564,"end":1558262,"audio":false},{"filename":"/localization/de.lua","crunched":0,"start":1558262,"end":1712943,"audio":false},{"filename":"/localization/en-us.lua","crunched":0,"start":1712943,"end":1859629,"audio":false},{"filename":"/localization/es_419.lua","crunched":0,"start":1859629,"end":2013191,"audio":false},{"filename":"/localization/es_ES.lua","crunched":0,"start":2013191,"end":2166861,"audio":false},{"filename":"/localization/fr.lua","crunched":0,"start":2166861,"end":2324411,"audio":false},{"filename":"/localization/id.lua","crunched":0,"start":2324411,"end":2476068,"audio":false},{"filename":"/localization/it.lua","crunched":0,"start":2476068,"end":2627934,"audio":false},{"filename":"/localization/ja.lua","crunched":0,"start":2627934,"end":2796331,"audio":false},{"filename":"/localization/ko.lua","crunched":0,"start":2796331,"end":2956404,"audio":false},{"filename":"/localization/nl.lua","crunched":0,"start":2956404,"end":3109175,"audio":false},{"filename":"/localization/pl.lua","crunched":0,"start":3109175,"end":3264061,"audio":false},{"filename":"/localization/pt_BR.lua","crunched":0,"start":3264061,"end":3417443,"audio":false},{"filename":"/localization/ru.lua","crunched":0,"start":3417443,"end":3599314,"audio":false},{"filename":"/localization/zh_CN.lua","crunched":0,"start":3599314,"end":3746721,"audio":false},{"filename":"/localization/zh_TW.lua","crunched":0,"start":3746721,"end":3893763,"audio":false},{"filename":"/main.lua","crunched":0,"start":3893763,"end":3905776,"audio":false},{"filename":"/resources/fonts/GoNotoCJKCore.ttf","crunched":0,"start":3905776,"end":22405748,"audio":false},{"filename":"/resources/fonts/GoNotoCurrent-Bold.ttf","crunched":0,"start":22405748,"end":36939792,"audio":false},{"filename":"/resources/fonts/NotoSans-Bold.ttf","crunched":0,"start":36939792,"end":37522396,"audio":false},{"filename":"/resources/fonts/NotoSansJP-Bold.ttf","crunched":0,"start":37522396,"end":43250224,"audio":false},{"filename":"/resources/fonts/NotoSansKR-Bold.ttf","crunched":0,"start":43250224,"end":49441048,"audio":false},{"filename":"/resources/fonts/NotoSansSC-Bold.ttf","crunched":0,"start":49441048,"end":59991164,"audio":false},{"filename":"/resources/fonts/NotoSansTC-Bold.ttf","crunched":0,"start":59991164,"end":67096476,"audio":false},{"filename":"/resources/fonts/m6x11plus.ttf","crunched":0,"start":67096476,"end":67131541,"audio":false},{"filename":"/resources/gamecontrollerdb.txt","crunched":0,"start":67131541,"end":67529365,"audio":false},{"filename":"/resources/shaders/CRT.fs","crunched":0,"start":67529365,"end":67536635,"audio":false},{"filename":"/resources/shaders/background.fs","crunched":0,"start":67536635,"end":67539155,"audio":false},{"filename":"/resources/shaders/booster.fs","crunched":0,"start":67539155,"end":67544478,"audio":false},{"filename":"/resources/shaders/debuff.fs","crunched":0,"start":67544478,"end":67549642,"audio":false},{"filename":"/resources/shaders/dissolve.fs","crunched":0,"start":67549642,"end":67553911,"audio":false},{"filename":"/resources/shaders/flame.fs","crunched":0,"start":67553911,"end":67556760,"audio":false},{"filename":"/resources/shaders/flash.fs","crunched":0,"start":67556760,"end":67557661,"audio":false},{"filename":"/resources/shaders/foil.fs","crunched":0,"start":67557661,"end":67563596,"audio":false},{"filename":"/resources/shaders/gold_seal.fs","crunched":0,"start":67563596,"end":67564397,"audio":false},{"filename":"/resources/shaders/holo.fs","crunched":0,"start":67564397,"end":67570404,"audio":false},{"filename":"/resources/shaders/hologram.fs","crunched":0,"start":67570404,"end":67576166,"audio":false},{"filename":"/resources/shaders/negative.fs","crunched":0,"start":67576166,"end":67581060,"audio":false},{"filename":"/resources/shaders/negative_shine.fs","crunched":0,"start":67581060,"end":67585970,"audio":false},{"filename":"/resources/shaders/played.fs","crunched":0,"start":67585970,"end":67590760,"audio":false},{"filename":"/resources/shaders/polychrome.fs","crunched":0,"start":67590760,"end":67596586,"audio":false},{"filename":"/resources/shaders/skew.fs","crunched":0,"start":67596586,"end":67597257,"audio":false},{"filename":"/resources/shaders/splash.fs","crunched":0,"start":67597257,"end":67599864,"audio":false},{"filename":"/resources/shaders/vortex.fs","crunched":0,"start":67599864,"end":67600675,"audio":false},{"filename":"/resources/shaders/voucher.fs","crunched":0,"start":67600675,"end":67605504,"audio":false},{"filename":"/resources/sounds/ambientFire1.ogg","crunched":0,"start":67605504,"end":68083835,"audio":true},{"filename":"/resources/sounds/ambientFire2.ogg","crunched":0,"start":68083835,"end":68592332,"audio":true},{"filename":"/resources/sounds/ambientFire3.ogg","crunched":0,"start":68592332,"end":69095889,"audio":true},{"filename":"/resources/sounds/ambientOrgan1.ogg","crunched":0,"start":69095889,"end":69476842,"audio":true},{"filename":"/resources/sounds/button.ogg","crunched":0,"start":69476842,"end":69484975,"audio":true},{"filename":"/resources/sounds/cancel.ogg","crunched":0,"start":69484975,"end":69495055,"audio":true},{"filename":"/resources/sounds/card1.ogg","crunched":0,"start":69495055,"end":69508993,"audio":true},{"filename":"/resources/sounds/card3.ogg","crunched":0,"start":69508993,"end":69520865,"audio":true},{"filename":"/resources/sounds/cardFan2.ogg","crunched":0,"start":69520865,"end":69537334,"audio":true},{"filename":"/resources/sounds/cardSlide1.ogg","crunched":0,"start":69537334,"end":69548262,"audio":true},{"filename":"/resources/sounds/cardSlide2.ogg","crunched":0,"start":69548262,"end":69558145,"audio":true},{"filename":"/resources/sounds/chips1.ogg","crunched":0,"start":69558145,"end":69567129,"audio":true},{"filename":"/resources/sounds/chips2.ogg","crunched":0,"start":69567129,"end":69579246,"audio":true},{"filename":"/resources/sounds/coin1.ogg","crunched":0,"start":69579246,"end":69590555,"audio":true},{"filename":"/resources/sounds/coin2.ogg","crunched":0,"start":69590555,"end":69600281,"audio":true},{"filename":"/resources/sounds/coin3.ogg","crunched":0,"start":69600281,"end":69611944,"audio":true},{"filename":"/resources/sounds/coin4.ogg","crunched":0,"start":69611944,"end":69622469,"audio":true},{"filename":"/resources/sounds/coin5.ogg","crunched":0,"start":69622469,"end":69635571,"audio":true},{"filename":"/resources/sounds/coin6.ogg","crunched":0,"start":69635571,"end":69653622,"audio":true},{"filename":"/resources/sounds/coin7.ogg","crunched":0,"start":69653622,"end":69664937,"audio":true},{"filename":"/resources/sounds/crumple1.ogg","crunched":0,"start":69664937,"end":69679121,"audio":true},{"filename":"/resources/sounds/crumple2.ogg","crunched":0,"start":69679121,"end":69693457,"audio":true},{"filename":"/resources/sounds/crumple3.ogg","crunched":0,"start":69693457,"end":69706741,"audio":true},{"filename":"/resources/sounds/crumple4.ogg","crunched":0,"start":69706741,"end":69719873,"audio":true},{"filename":"/resources/sounds/crumple5.ogg","crunched":0,"start":69719873,"end":69733679,"audio":true},{"filename":"/resources/sounds/crumpleLong1.ogg","crunched":0,"start":69733679,"end":69784817,"audio":true},{"filename":"/resources/sounds/crumpleLong2.ogg","crunched":0,"start":69784817,"end":69839559,"audio":true},{"filename":"/resources/sounds/explosion1.ogg","crunched":0,"start":69839559,"end":69887985,"audio":true},{"filename":"/resources/sounds/explosion_buildup1.ogg","crunched":0,"start":69887985,"end":69919836,"audio":true},{"filename":"/resources/sounds/explosion_release1.ogg","crunched":0,"start":69919836,"end":69951834,"audio":true},{"filename":"/resources/sounds/foil1.ogg","crunched":0,"start":69951834,"end":69960600,"audio":true},{"filename":"/resources/sounds/foil2.ogg","crunched":0,"start":69960600,"end":69970142,"audio":true},{"filename":"/resources/sounds/generic1.ogg","crunched":0,"start":69970142,"end":69977277,"audio":true},{"filename":"/resources/sounds/glass1.ogg","crunched":0,"start":69977277,"end":69994231,"audio":true},{"filename":"/resources/sounds/glass2.ogg","crunched":0,"start":69994231,"end":70011028,"audio":true},{"filename":"/resources/sounds/glass3.ogg","crunched":0,"start":70011028,"end":70027600,"audio":true},{"filename":"/resources/sounds/glass4.ogg","crunched":0,"start":70027600,"end":70045104,"audio":true},{"filename":"/resources/sounds/glass5.ogg","crunched":0,"start":70045104,"end":70062239,"audio":true},{"filename":"/resources/sounds/glass6.ogg","crunched":0,"start":70062239,"end":70080284,"audio":true},{"filename":"/resources/sounds/gold_seal.ogg","crunched":0,"start":70080284,"end":70093568,"audio":true},{"filename":"/resources/sounds/gong.ogg","crunched":0,"start":70093568,"end":70111713,"audio":true},{"filename":"/resources/sounds/highlight1.ogg","crunched":0,"start":70111713,"end":70118900,"audio":true},{"filename":"/resources/sounds/highlight2.ogg","crunched":0,"start":70118900,"end":70132284,"audio":true},{"filename":"/resources/sounds/holo1.ogg","crunched":0,"start":70132284,"end":70144839,"audio":true},{"filename":"/resources/sounds/introPad1.ogg","crunched":0,"start":70144839,"end":70478857,"audio":true},{"filename":"/resources/sounds/magic_crumple.ogg","crunched":0,"start":70478857,"end":70564986,"audio":true},{"filename":"/resources/sounds/magic_crumple2.ogg","crunched":0,"start":70564986,"end":70600316,"audio":true},{"filename":"/resources/sounds/magic_crumple3.ogg","crunched":0,"start":70600316,"end":70624746,"audio":true},{"filename":"/resources/sounds/multhit1.ogg","crunched":0,"start":70624746,"end":70636828,"audio":true},{"filename":"/resources/sounds/multhit2.ogg","crunched":0,"start":70636828,"end":70651780,"audio":true},{"filename":"/resources/sounds/music1.ogg","crunched":0,"start":70651780,"end":73590522,"audio":true},{"filename":"/resources/sounds/music2.ogg","crunched":0,"start":73590522,"end":76205791,"audio":true},{"filename":"/resources/sounds/music3.ogg","crunched":0,"start":76205791,"end":78716849,"audio":true},{"filename":"/resources/sounds/music4.ogg","crunched":0,"start":78716849,"end":81525246,"audio":true},{"filename":"/resources/sounds/music5.ogg","crunched":0,"start":81525246,"end":84371074,"audio":true},{"filename":"/resources/sounds/negative.ogg","crunched":0,"start":84371074,"end":84384272,"audio":true},{"filename":"/resources/sounds/other1.ogg","crunched":0,"start":84384272,"end":84396420,"audio":true},{"filename":"/resources/sounds/paper1.ogg","crunched":0,"start":84396420,"end":84401692,"audio":true},{"filename":"/resources/sounds/polychrome1.ogg","crunched":0,"start":84401692,"end":84431713,"audio":true},{"filename":"/resources/sounds/slice1.ogg","crunched":0,"start":84431713,"end":84440210,"audio":true},{"filename":"/resources/sounds/splash_buildup.ogg","crunched":0,"start":84440210,"end":84779769,"audio":true},{"filename":"/resources/sounds/tarot1.ogg","crunched":0,"start":84779769,"end":84788890,"audio":true},{"filename":"/resources/sounds/tarot2.ogg","crunched":0,"start":84788890,"end":84799712,"audio":true},{"filename":"/resources/sounds/timpani.ogg","crunched":0,"start":84799712,"end":84813903,"audio":true},{"filename":"/resources/sounds/voice1.ogg","crunched":0,"start":84813903,"end":84820987,"audio":true},{"filename":"/resources/sounds/voice10.ogg","crunched":0,"start":84820987,"end":84828078,"audio":true},{"filename":"/resources/sounds/voice11.ogg","crunched":0,"start":84828078,"end":84835067,"audio":true},{"filename":"/resources/sounds/voice2.ogg","crunched":0,"start":84835067,"end":84842087,"audio":true},{"filename":"/resources/sounds/voice3.ogg","crunched":0,"start":84842087,"end":84849186,"audio":true},{"filename":"/resources/sounds/voice4.ogg","crunched":0,"start":84849186,"end":84856549,"audio":true},{"filename":"/resources/sounds/voice5.ogg","crunched":0,"start":84856549,"end":84863744,"audio":true},{"filename":"/resources/sounds/voice6.ogg","crunched":0,"start":84863744,"end":84870863,"audio":true},{"filename":"/resources/sounds/voice7.ogg","crunched":0,"start":84870863,"end":84877924,"audio":true},{"filename":"/resources/sounds/voice8.ogg","crunched":0,"start":84877924,"end":84885088,"audio":true},{"filename":"/resources/sounds/voice9.ogg","crunched":0,"start":84885088,"end":84892254,"audio":true},{"filename":"/resources/sounds/whoosh.ogg","crunched":0,"start":84892254,"end":84902166,"audio":true},{"filename":"/resources/sounds/whoosh1.ogg","crunched":0,"start":84902166,"end":84915068,"audio":true},{"filename":"/resources/sounds/whoosh2.ogg","crunched":0,"start":84915068,"end":84927916,"audio":true},{"filename":"/resources/sounds/whoosh_long.ogg","crunched":0,"start":84927916,"end":85042097,"audio":true},{"filename":"/resources/sounds/win.ogg","crunched":0,"start":85042097,"end":85078663,"audio":true},{"filename":"/resources/textures/1x/8BitDeck.png","crunched":0,"start":85078663,"end":85139802,"audio":false},{"filename":"/resources/textures/1x/8BitDeck_opt2.png","crunched":0,"start":85139802,"end":85212337,"audio":false},{"filename":"/resources/textures/1x/BlindChips.png","crunched":0,"start":85212337,"end":85392212,"audio":false},{"filename":"/resources/textures/1x/Enhancers.png","crunched":0,"start":85392212,"end":85471563,"audio":false},{"filename":"/resources/textures/1x/Jokers.png","crunched":0,"start":85471563,"end":86136814,"audio":false},{"filename":"/resources/textures/1x/ShopSignAnimation.png","crunched":0,"start":86136814,"end":86150970,"audio":false},{"filename":"/resources/textures/1x/Tarots.png","crunched":0,"start":86150970,"end":86282642,"audio":false},{"filename":"/resources/textures/1x/Vouchers.png","crunched":0,"start":86282642,"end":86376386,"audio":false},{"filename":"/resources/textures/1x/balatro.png","crunched":0,"start":86376386,"end":86419924,"audio":false},{"filename":"/resources/textures/1x/balatro_alt.png","crunched":0,"start":86419924,"end":86454744,"audio":false},{"filename":"/resources/textures/1x/boosters.png","crunched":0,"start":86454744,"end":86654541,"audio":false},{"filename":"/resources/textures/1x/chips.png","crunched":0,"start":86654541,"end":86661780,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AC_1.png","crunched":0,"start":86661780,"end":86670608,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AC_2.png","crunched":0,"start":86670608,"end":86679434,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AU_1.png","crunched":0,"start":86679434,"end":86686793,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AU_2.png","crunched":0,"start":86686793,"end":86695931,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_BUG_1.png","crunched":0,"start":86695931,"end":86706263,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_BUG_2.png","crunched":0,"start":86706263,"end":86717828,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_C7_1.png","crunched":0,"start":86717828,"end":86727130,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_C7_2.png","crunched":0,"start":86727130,"end":86736408,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CL_1.png","crunched":0,"start":86736408,"end":86745728,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CL_2.png","crunched":0,"start":86745728,"end":86754516,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CR_1.png","crunched":0,"start":86754516,"end":86763250,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CR_2.png","crunched":0,"start":86763250,"end":86772659,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CYP_1.png","crunched":0,"start":86772659,"end":86781418,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CYP_2.png","crunched":0,"start":86781418,"end":86790195,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_D2_1.png","crunched":0,"start":86790195,"end":86798924,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_D2_2.png","crunched":0,"start":86798924,"end":86807708,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DBD_1.png","crunched":0,"start":86807708,"end":86816834,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DBD_2.png","crunched":0,"start":86816834,"end":86826206,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DS_1.png","crunched":0,"start":86826206,"end":86834101,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DS_2.png","crunched":0,"start":86834101,"end":86842021,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DTD_1.png","crunched":0,"start":86842021,"end":86850051,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DTD_2.png","crunched":0,"start":86850051,"end":86858183,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_EG_1.png","crunched":0,"start":86858183,"end":86864026,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_EG_2.png","crunched":0,"start":86864026,"end":86870116,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_FO_1.png","crunched":0,"start":86870116,"end":86879442,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_FO_2.png","crunched":0,"start":86879442,"end":86889083,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_PC_1.png","crunched":0,"start":86889083,"end":86897235,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_PC_2.png","crunched":0,"start":86897235,"end":86905707,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_R_1.png","crunched":0,"start":86905707,"end":86917074,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_R_2.png","crunched":0,"start":86917074,"end":86929060,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SK_1.png","crunched":0,"start":86929060,"end":86939525,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SK_2.png","crunched":0,"start":86939525,"end":86949872,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STP_1.png","crunched":0,"start":86949872,"end":86958477,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STP_2.png","crunched":0,"start":86958477,"end":86967086,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STS_1.png","crunched":0,"start":86967086,"end":86976545,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STS_2.png","crunched":0,"start":86976545,"end":86986716,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SV_1.png","crunched":0,"start":86986716,"end":86996330,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SV_2.png","crunched":0,"start":86996330,"end":87006577,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TBoI_1.png","crunched":0,"start":87006577,"end":87014655,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TBoI_2.png","crunched":0,"start":87014655,"end":87022394,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TW_1.png","crunched":0,"start":87022394,"end":87031603,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TW_2.png","crunched":0,"start":87031603,"end":87040688,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_VS_1.png","crunched":0,"start":87040688,"end":87048150,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_VS_2.png","crunched":0,"start":87048150,"end":87057302,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_WF_1.png","crunched":0,"start":87057302,"end":87065910,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_WF_2.png","crunched":0,"start":87065910,"end":87076058,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_XR_1.png","crunched":0,"start":87076058,"end":87085867,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_XR_2.png","crunched":0,"start":87085867,"end":87095607,"audio":false},{"filename":"/resources/textures/1x/gamepad_ui.png","crunched":0,"start":87095607,"end":87136724,"audio":false},{"filename":"/resources/textures/1x/icons.png","crunched":0,"start":87136724,"end":87150236,"audio":false},{"filename":"/resources/textures/1x/localthunk-logo.png","crunched":0,"start":87150236,"end":87308056,"audio":false},{"filename":"/resources/textures/1x/playstack-logo.png","crunched":0,"start":87308056,"end":87481843,"audio":false},{"filename":"/resources/textures/1x/stickers.png","crunched":0,"start":87481843,"end":87491318,"audio":false},{"filename":"/resources/textures/1x/tags.png","crunched":0,"start":87491318,"end":87502111,"audio":false},{"filename":"/resources/textures/1x/ui_assets.png","crunched":0,"start":87502111,"end":87503706,"audio":false},{"filename":"/resources/textures/1x/ui_assets_opt2.png","crunched":0,"start":87503706,"end":87505286,"audio":false},{"filename":"/resources/textures/2x/8BitDeck.png","crunched":0,"start":87505286,"end":87665424,"audio":false},{"filename":"/resources/textures/2x/8BitDeck_opt2.png","crunched":0,"start":87665424,"end":87835085,"audio":false},{"filename":"/resources/textures/2x/BlindChips.png","crunched":0,"start":87835085,"end":88338251,"audio":false},{"filename":"/resources/textures/2x/Enhancers.png","crunched":0,"start":88338251,"end":88485293,"audio":false},{"filename":"/resources/textures/2x/Jokers.png","crunched":0,"start":88485293,"end":89876407,"audio":false},{"filename":"/resources/textures/2x/ShopSignAnimation.png","crunched":0,"start":89876407,"end":89912226,"audio":false},{"filename":"/resources/textures/2x/Tarots.png","crunched":0,"start":89912226,"end":90197533,"audio":false},{"filename":"/resources/textures/2x/Vouchers.png","crunched":0,"start":90197533,"end":90413537,"audio":false},{"filename":"/resources/textures/2x/balatro.png","crunched":0,"start":90413537,"end":90491352,"audio":false},{"filename":"/resources/textures/2x/balatro_alt.png","crunched":0,"start":90491352,"end":90558258,"audio":false},{"filename":"/resources/textures/2x/boosters.png","crunched":0,"start":90558258,"end":90893457,"audio":false},{"filename":"/resources/textures/2x/chips.png","crunched":0,"start":90893457,"end":90907123,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AC_1.png","crunched":0,"start":90907123,"end":90924438,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AC_2.png","crunched":0,"start":90924438,"end":90941790,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AU_1.png","crunched":0,"start":90941790,"end":90957482,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AU_2.png","crunched":0,"start":90957482,"end":90974639,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_BUG_1.png","crunched":0,"start":90974639,"end":90993613,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_BUG_2.png","crunched":0,"start":90993613,"end":91013774,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_C7_1.png","crunched":0,"start":91013774,"end":91031223,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_C7_2.png","crunched":0,"start":91031223,"end":91048961,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CL_1.png","crunched":0,"start":91048961,"end":91066881,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CL_2.png","crunched":0,"start":91066881,"end":91083912,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CR_1.png","crunched":0,"start":91083912,"end":91100769,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CR_2.png","crunched":0,"start":91100769,"end":91118220,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CYP_1.png","crunched":0,"start":91118220,"end":91136126,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CYP_2.png","crunched":0,"start":91136126,"end":91153975,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_D2_1.png","crunched":0,"start":91153975,"end":91170879,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_D2_2.png","crunched":0,"start":91170879,"end":91187837,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DBD_1.png","crunched":0,"start":91187837,"end":91205438,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DBD_2.png","crunched":0,"start":91205438,"end":91223244,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DS_1.png","crunched":0,"start":91223244,"end":91239859,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DS_2.png","crunched":0,"start":91239859,"end":91256501,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DTD_1.png","crunched":0,"start":91256501,"end":91272116,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DTD_2.png","crunched":0,"start":91272116,"end":91287888,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_EG_1.png","crunched":0,"start":91287888,"end":91301379,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_EG_2.png","crunched":0,"start":91301379,"end":91315217,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_FO_1.png","crunched":0,"start":91315217,"end":91333116,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_FO_2.png","crunched":0,"start":91333116,"end":91351454,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_PC_1.png","crunched":0,"start":91351454,"end":91368474,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_PC_2.png","crunched":0,"start":91368474,"end":91385517,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_R_1.png","crunched":0,"start":91385517,"end":91406125,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_R_2.png","crunched":0,"start":91406125,"end":91427937,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SK_1.png","crunched":0,"start":91427937,"end":91447551,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SK_2.png","crunched":0,"start":91447551,"end":91466221,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STP_1.png","crunched":0,"start":91466221,"end":91483180,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STP_2.png","crunched":0,"start":91483180,"end":91500177,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STS_1.png","crunched":0,"start":91500177,"end":91518231,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STS_2.png","crunched":0,"start":91518231,"end":91537519,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SV_1.png","crunched":0,"start":91537519,"end":91555151,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SV_2.png","crunched":0,"start":91555151,"end":91573423,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TBoI_1.png","crunched":0,"start":91573423,"end":91589829,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TBoI_2.png","crunched":0,"start":91589829,"end":91606213,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TW_1.png","crunched":0,"start":91606213,"end":91623425,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TW_2.png","crunched":0,"start":91623425,"end":91640617,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_VS_1.png","crunched":0,"start":91640617,"end":91656156,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_VS_2.png","crunched":0,"start":91656156,"end":91673378,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_WF_1.png","crunched":0,"start":91673378,"end":91690913,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_WF_2.png","crunched":0,"start":91690913,"end":91709856,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_XR_1.png","crunched":0,"start":91709856,"end":91728494,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_XR_2.png","crunched":0,"start":91728494,"end":91746212,"audio":false},{"filename":"/resources/textures/2x/gamepad_ui.png","crunched":0,"start":91746212,"end":91864031,"audio":false},{"filename":"/resources/textures/2x/icons.png","crunched":0,"start":91864031,"end":91896304,"audio":false},{"filename":"/resources/textures/2x/localthunk-logo.png","crunched":0,"start":91896304,"end":92397054,"audio":false},{"filename":"/resources/textures/2x/playstack-logo.png","crunched":0,"start":92397054,"end":92855638,"audio":false},{"filename":"/resources/textures/2x/stickers.png","crunched":0,"start":92855638,"end":92883596,"audio":false},{"filename":"/resources/textures/2x/tags.png","crunched":0,"start":92883596,"end":92904069,"audio":false},{"filename":"/resources/textures/2x/ui_assets.png","crunched":0,"start":92904069,"end":92907504,"audio":false},{"filename":"/resources/textures/2x/ui_assets_opt2.png","crunched":0,"start":92907504,"end":92910939,"audio":false},{"filename":"/resources/textures/README.txt","crunched":0,"start":92910939,"end":92911368,"audio":false},{"filename":"/tag.lua","crunched":0,"start":92911368,"end":92936507,"audio":false},{"filename":"/version.jkr","crunched":0,"start":92936507,"end":92936542,"audio":false}]});
})();
