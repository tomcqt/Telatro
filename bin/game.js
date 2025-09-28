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
  loadPackage({"package_uuid":"0cbdb70e-2fae-4b39-8966-179e5f4d8620","remote_package_size":92936629,"files":[{"filename":"/back.lua","crunched":0,"start":0,"end":12555,"audio":false},{"filename":"/blind.lua","crunched":0,"start":12555,"end":40089,"audio":false},{"filename":"/card.lua","crunched":0,"start":40089,"end":282640,"audio":false},{"filename":"/card_character.lua","crunched":0,"start":282640,"end":287998,"audio":false},{"filename":"/cardarea.lua","crunched":0,"start":287998,"end":320080,"audio":false},{"filename":"/challenges.lua","crunched":0,"start":320080,"end":344012,"audio":false},{"filename":"/conf.lua","crunched":0,"start":344012,"end":344222,"audio":false},{"filename":"/engine/animatedsprite.lua","crunched":0,"start":344222,"end":347494,"audio":false},{"filename":"/engine/controller.lua","crunched":0,"start":347494,"end":408148,"audio":false},{"filename":"/engine/event.lua","crunched":0,"start":408148,"end":415182,"audio":false},{"filename":"/engine/http_manager.lua","crunched":0,"start":415182,"end":415852,"audio":false},{"filename":"/engine/moveable.lua","crunched":0,"start":415852,"end":436383,"audio":false},{"filename":"/engine/node.lua","crunched":0,"start":436383,"end":452100,"audio":false},{"filename":"/engine/object.lua","crunched":0,"start":452100,"end":452766,"audio":false},{"filename":"/engine/particles.lua","crunched":0,"start":452766,"end":459361,"audio":false},{"filename":"/engine/profile.lua","crunched":0,"start":459361,"end":463934,"audio":false},{"filename":"/engine/save_manager.lua","crunched":0,"start":463934,"end":467728,"audio":false},{"filename":"/engine/sound_manager.lua","crunched":0,"start":467728,"end":474656,"audio":false},{"filename":"/engine/sprite.lua","crunched":0,"start":474656,"end":482622,"audio":false},{"filename":"/engine/string_packer.lua","crunched":0,"start":482622,"end":485402,"audio":false},{"filename":"/engine/text.lua","crunched":0,"start":485402,"end":500358,"audio":false},{"filename":"/engine/ui.lua","crunched":0,"start":500358,"end":545655,"audio":false},{"filename":"/functions/UI_definitions.lua","crunched":0,"start":545655,"end":897898,"audio":false},{"filename":"/functions/button_callbacks.lua","crunched":0,"start":897898,"end":1015389,"audio":false},{"filename":"/functions/common_events.lua","crunched":0,"start":1015389,"end":1146543,"audio":false},{"filename":"/functions/misc_functions.lua","crunched":0,"start":1146543,"end":1220091,"audio":false},{"filename":"/functions/state_events.lua","crunched":0,"start":1220091,"end":1296053,"audio":false},{"filename":"/functions/test_functions.lua","crunched":0,"start":1296053,"end":1304202,"audio":false},{"filename":"/game.lua","crunched":0,"start":1304202,"end":1541574,"audio":false},{"filename":"/globals.lua","crunched":0,"start":1541574,"end":1558272,"audio":false},{"filename":"/localization/de.lua","crunched":0,"start":1558272,"end":1712953,"audio":false},{"filename":"/localization/en-us.lua","crunched":0,"start":1712953,"end":1859716,"audio":false},{"filename":"/localization/es_419.lua","crunched":0,"start":1859716,"end":2013278,"audio":false},{"filename":"/localization/es_ES.lua","crunched":0,"start":2013278,"end":2166948,"audio":false},{"filename":"/localization/fr.lua","crunched":0,"start":2166948,"end":2324498,"audio":false},{"filename":"/localization/id.lua","crunched":0,"start":2324498,"end":2476155,"audio":false},{"filename":"/localization/it.lua","crunched":0,"start":2476155,"end":2628021,"audio":false},{"filename":"/localization/ja.lua","crunched":0,"start":2628021,"end":2796418,"audio":false},{"filename":"/localization/ko.lua","crunched":0,"start":2796418,"end":2956491,"audio":false},{"filename":"/localization/nl.lua","crunched":0,"start":2956491,"end":3109262,"audio":false},{"filename":"/localization/pl.lua","crunched":0,"start":3109262,"end":3264148,"audio":false},{"filename":"/localization/pt_BR.lua","crunched":0,"start":3264148,"end":3417530,"audio":false},{"filename":"/localization/ru.lua","crunched":0,"start":3417530,"end":3599401,"audio":false},{"filename":"/localization/zh_CN.lua","crunched":0,"start":3599401,"end":3746808,"audio":false},{"filename":"/localization/zh_TW.lua","crunched":0,"start":3746808,"end":3893850,"audio":false},{"filename":"/main.lua","crunched":0,"start":3893850,"end":3905863,"audio":false},{"filename":"/resources/fonts/GoNotoCJKCore.ttf","crunched":0,"start":3905863,"end":22405835,"audio":false},{"filename":"/resources/fonts/GoNotoCurrent-Bold.ttf","crunched":0,"start":22405835,"end":36939879,"audio":false},{"filename":"/resources/fonts/NotoSans-Bold.ttf","crunched":0,"start":36939879,"end":37522483,"audio":false},{"filename":"/resources/fonts/NotoSansJP-Bold.ttf","crunched":0,"start":37522483,"end":43250311,"audio":false},{"filename":"/resources/fonts/NotoSansKR-Bold.ttf","crunched":0,"start":43250311,"end":49441135,"audio":false},{"filename":"/resources/fonts/NotoSansSC-Bold.ttf","crunched":0,"start":49441135,"end":59991251,"audio":false},{"filename":"/resources/fonts/NotoSansTC-Bold.ttf","crunched":0,"start":59991251,"end":67096563,"audio":false},{"filename":"/resources/fonts/m6x11plus.ttf","crunched":0,"start":67096563,"end":67131628,"audio":false},{"filename":"/resources/gamecontrollerdb.txt","crunched":0,"start":67131628,"end":67529452,"audio":false},{"filename":"/resources/shaders/CRT.fs","crunched":0,"start":67529452,"end":67536722,"audio":false},{"filename":"/resources/shaders/background.fs","crunched":0,"start":67536722,"end":67539242,"audio":false},{"filename":"/resources/shaders/booster.fs","crunched":0,"start":67539242,"end":67544565,"audio":false},{"filename":"/resources/shaders/debuff.fs","crunched":0,"start":67544565,"end":67549729,"audio":false},{"filename":"/resources/shaders/dissolve.fs","crunched":0,"start":67549729,"end":67553998,"audio":false},{"filename":"/resources/shaders/flame.fs","crunched":0,"start":67553998,"end":67556847,"audio":false},{"filename":"/resources/shaders/flash.fs","crunched":0,"start":67556847,"end":67557748,"audio":false},{"filename":"/resources/shaders/foil.fs","crunched":0,"start":67557748,"end":67563683,"audio":false},{"filename":"/resources/shaders/gold_seal.fs","crunched":0,"start":67563683,"end":67564484,"audio":false},{"filename":"/resources/shaders/holo.fs","crunched":0,"start":67564484,"end":67570491,"audio":false},{"filename":"/resources/shaders/hologram.fs","crunched":0,"start":67570491,"end":67576253,"audio":false},{"filename":"/resources/shaders/negative.fs","crunched":0,"start":67576253,"end":67581147,"audio":false},{"filename":"/resources/shaders/negative_shine.fs","crunched":0,"start":67581147,"end":67586057,"audio":false},{"filename":"/resources/shaders/played.fs","crunched":0,"start":67586057,"end":67590847,"audio":false},{"filename":"/resources/shaders/polychrome.fs","crunched":0,"start":67590847,"end":67596673,"audio":false},{"filename":"/resources/shaders/skew.fs","crunched":0,"start":67596673,"end":67597344,"audio":false},{"filename":"/resources/shaders/splash.fs","crunched":0,"start":67597344,"end":67599951,"audio":false},{"filename":"/resources/shaders/vortex.fs","crunched":0,"start":67599951,"end":67600762,"audio":false},{"filename":"/resources/shaders/voucher.fs","crunched":0,"start":67600762,"end":67605591,"audio":false},{"filename":"/resources/sounds/ambientFire1.ogg","crunched":0,"start":67605591,"end":68083922,"audio":true},{"filename":"/resources/sounds/ambientFire2.ogg","crunched":0,"start":68083922,"end":68592419,"audio":true},{"filename":"/resources/sounds/ambientFire3.ogg","crunched":0,"start":68592419,"end":69095976,"audio":true},{"filename":"/resources/sounds/ambientOrgan1.ogg","crunched":0,"start":69095976,"end":69476929,"audio":true},{"filename":"/resources/sounds/button.ogg","crunched":0,"start":69476929,"end":69485062,"audio":true},{"filename":"/resources/sounds/cancel.ogg","crunched":0,"start":69485062,"end":69495142,"audio":true},{"filename":"/resources/sounds/card1.ogg","crunched":0,"start":69495142,"end":69509080,"audio":true},{"filename":"/resources/sounds/card3.ogg","crunched":0,"start":69509080,"end":69520952,"audio":true},{"filename":"/resources/sounds/cardFan2.ogg","crunched":0,"start":69520952,"end":69537421,"audio":true},{"filename":"/resources/sounds/cardSlide1.ogg","crunched":0,"start":69537421,"end":69548349,"audio":true},{"filename":"/resources/sounds/cardSlide2.ogg","crunched":0,"start":69548349,"end":69558232,"audio":true},{"filename":"/resources/sounds/chips1.ogg","crunched":0,"start":69558232,"end":69567216,"audio":true},{"filename":"/resources/sounds/chips2.ogg","crunched":0,"start":69567216,"end":69579333,"audio":true},{"filename":"/resources/sounds/coin1.ogg","crunched":0,"start":69579333,"end":69590642,"audio":true},{"filename":"/resources/sounds/coin2.ogg","crunched":0,"start":69590642,"end":69600368,"audio":true},{"filename":"/resources/sounds/coin3.ogg","crunched":0,"start":69600368,"end":69612031,"audio":true},{"filename":"/resources/sounds/coin4.ogg","crunched":0,"start":69612031,"end":69622556,"audio":true},{"filename":"/resources/sounds/coin5.ogg","crunched":0,"start":69622556,"end":69635658,"audio":true},{"filename":"/resources/sounds/coin6.ogg","crunched":0,"start":69635658,"end":69653709,"audio":true},{"filename":"/resources/sounds/coin7.ogg","crunched":0,"start":69653709,"end":69665024,"audio":true},{"filename":"/resources/sounds/crumple1.ogg","crunched":0,"start":69665024,"end":69679208,"audio":true},{"filename":"/resources/sounds/crumple2.ogg","crunched":0,"start":69679208,"end":69693544,"audio":true},{"filename":"/resources/sounds/crumple3.ogg","crunched":0,"start":69693544,"end":69706828,"audio":true},{"filename":"/resources/sounds/crumple4.ogg","crunched":0,"start":69706828,"end":69719960,"audio":true},{"filename":"/resources/sounds/crumple5.ogg","crunched":0,"start":69719960,"end":69733766,"audio":true},{"filename":"/resources/sounds/crumpleLong1.ogg","crunched":0,"start":69733766,"end":69784904,"audio":true},{"filename":"/resources/sounds/crumpleLong2.ogg","crunched":0,"start":69784904,"end":69839646,"audio":true},{"filename":"/resources/sounds/explosion1.ogg","crunched":0,"start":69839646,"end":69888072,"audio":true},{"filename":"/resources/sounds/explosion_buildup1.ogg","crunched":0,"start":69888072,"end":69919923,"audio":true},{"filename":"/resources/sounds/explosion_release1.ogg","crunched":0,"start":69919923,"end":69951921,"audio":true},{"filename":"/resources/sounds/foil1.ogg","crunched":0,"start":69951921,"end":69960687,"audio":true},{"filename":"/resources/sounds/foil2.ogg","crunched":0,"start":69960687,"end":69970229,"audio":true},{"filename":"/resources/sounds/generic1.ogg","crunched":0,"start":69970229,"end":69977364,"audio":true},{"filename":"/resources/sounds/glass1.ogg","crunched":0,"start":69977364,"end":69994318,"audio":true},{"filename":"/resources/sounds/glass2.ogg","crunched":0,"start":69994318,"end":70011115,"audio":true},{"filename":"/resources/sounds/glass3.ogg","crunched":0,"start":70011115,"end":70027687,"audio":true},{"filename":"/resources/sounds/glass4.ogg","crunched":0,"start":70027687,"end":70045191,"audio":true},{"filename":"/resources/sounds/glass5.ogg","crunched":0,"start":70045191,"end":70062326,"audio":true},{"filename":"/resources/sounds/glass6.ogg","crunched":0,"start":70062326,"end":70080371,"audio":true},{"filename":"/resources/sounds/gold_seal.ogg","crunched":0,"start":70080371,"end":70093655,"audio":true},{"filename":"/resources/sounds/gong.ogg","crunched":0,"start":70093655,"end":70111800,"audio":true},{"filename":"/resources/sounds/highlight1.ogg","crunched":0,"start":70111800,"end":70118987,"audio":true},{"filename":"/resources/sounds/highlight2.ogg","crunched":0,"start":70118987,"end":70132371,"audio":true},{"filename":"/resources/sounds/holo1.ogg","crunched":0,"start":70132371,"end":70144926,"audio":true},{"filename":"/resources/sounds/introPad1.ogg","crunched":0,"start":70144926,"end":70478944,"audio":true},{"filename":"/resources/sounds/magic_crumple.ogg","crunched":0,"start":70478944,"end":70565073,"audio":true},{"filename":"/resources/sounds/magic_crumple2.ogg","crunched":0,"start":70565073,"end":70600403,"audio":true},{"filename":"/resources/sounds/magic_crumple3.ogg","crunched":0,"start":70600403,"end":70624833,"audio":true},{"filename":"/resources/sounds/multhit1.ogg","crunched":0,"start":70624833,"end":70636915,"audio":true},{"filename":"/resources/sounds/multhit2.ogg","crunched":0,"start":70636915,"end":70651867,"audio":true},{"filename":"/resources/sounds/music1.ogg","crunched":0,"start":70651867,"end":73590609,"audio":true},{"filename":"/resources/sounds/music2.ogg","crunched":0,"start":73590609,"end":76205878,"audio":true},{"filename":"/resources/sounds/music3.ogg","crunched":0,"start":76205878,"end":78716936,"audio":true},{"filename":"/resources/sounds/music4.ogg","crunched":0,"start":78716936,"end":81525333,"audio":true},{"filename":"/resources/sounds/music5.ogg","crunched":0,"start":81525333,"end":84371161,"audio":true},{"filename":"/resources/sounds/negative.ogg","crunched":0,"start":84371161,"end":84384359,"audio":true},{"filename":"/resources/sounds/other1.ogg","crunched":0,"start":84384359,"end":84396507,"audio":true},{"filename":"/resources/sounds/paper1.ogg","crunched":0,"start":84396507,"end":84401779,"audio":true},{"filename":"/resources/sounds/polychrome1.ogg","crunched":0,"start":84401779,"end":84431800,"audio":true},{"filename":"/resources/sounds/slice1.ogg","crunched":0,"start":84431800,"end":84440297,"audio":true},{"filename":"/resources/sounds/splash_buildup.ogg","crunched":0,"start":84440297,"end":84779856,"audio":true},{"filename":"/resources/sounds/tarot1.ogg","crunched":0,"start":84779856,"end":84788977,"audio":true},{"filename":"/resources/sounds/tarot2.ogg","crunched":0,"start":84788977,"end":84799799,"audio":true},{"filename":"/resources/sounds/timpani.ogg","crunched":0,"start":84799799,"end":84813990,"audio":true},{"filename":"/resources/sounds/voice1.ogg","crunched":0,"start":84813990,"end":84821074,"audio":true},{"filename":"/resources/sounds/voice10.ogg","crunched":0,"start":84821074,"end":84828165,"audio":true},{"filename":"/resources/sounds/voice11.ogg","crunched":0,"start":84828165,"end":84835154,"audio":true},{"filename":"/resources/sounds/voice2.ogg","crunched":0,"start":84835154,"end":84842174,"audio":true},{"filename":"/resources/sounds/voice3.ogg","crunched":0,"start":84842174,"end":84849273,"audio":true},{"filename":"/resources/sounds/voice4.ogg","crunched":0,"start":84849273,"end":84856636,"audio":true},{"filename":"/resources/sounds/voice5.ogg","crunched":0,"start":84856636,"end":84863831,"audio":true},{"filename":"/resources/sounds/voice6.ogg","crunched":0,"start":84863831,"end":84870950,"audio":true},{"filename":"/resources/sounds/voice7.ogg","crunched":0,"start":84870950,"end":84878011,"audio":true},{"filename":"/resources/sounds/voice8.ogg","crunched":0,"start":84878011,"end":84885175,"audio":true},{"filename":"/resources/sounds/voice9.ogg","crunched":0,"start":84885175,"end":84892341,"audio":true},{"filename":"/resources/sounds/whoosh.ogg","crunched":0,"start":84892341,"end":84902253,"audio":true},{"filename":"/resources/sounds/whoosh1.ogg","crunched":0,"start":84902253,"end":84915155,"audio":true},{"filename":"/resources/sounds/whoosh2.ogg","crunched":0,"start":84915155,"end":84928003,"audio":true},{"filename":"/resources/sounds/whoosh_long.ogg","crunched":0,"start":84928003,"end":85042184,"audio":true},{"filename":"/resources/sounds/win.ogg","crunched":0,"start":85042184,"end":85078750,"audio":true},{"filename":"/resources/textures/1x/8BitDeck.png","crunched":0,"start":85078750,"end":85139889,"audio":false},{"filename":"/resources/textures/1x/8BitDeck_opt2.png","crunched":0,"start":85139889,"end":85212424,"audio":false},{"filename":"/resources/textures/1x/BlindChips.png","crunched":0,"start":85212424,"end":85392299,"audio":false},{"filename":"/resources/textures/1x/Enhancers.png","crunched":0,"start":85392299,"end":85471650,"audio":false},{"filename":"/resources/textures/1x/Jokers.png","crunched":0,"start":85471650,"end":86136901,"audio":false},{"filename":"/resources/textures/1x/ShopSignAnimation.png","crunched":0,"start":86136901,"end":86151057,"audio":false},{"filename":"/resources/textures/1x/Tarots.png","crunched":0,"start":86151057,"end":86282729,"audio":false},{"filename":"/resources/textures/1x/Vouchers.png","crunched":0,"start":86282729,"end":86376473,"audio":false},{"filename":"/resources/textures/1x/balatro.png","crunched":0,"start":86376473,"end":86420011,"audio":false},{"filename":"/resources/textures/1x/balatro_alt.png","crunched":0,"start":86420011,"end":86454831,"audio":false},{"filename":"/resources/textures/1x/boosters.png","crunched":0,"start":86454831,"end":86654628,"audio":false},{"filename":"/resources/textures/1x/chips.png","crunched":0,"start":86654628,"end":86661867,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AC_1.png","crunched":0,"start":86661867,"end":86670695,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AC_2.png","crunched":0,"start":86670695,"end":86679521,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AU_1.png","crunched":0,"start":86679521,"end":86686880,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AU_2.png","crunched":0,"start":86686880,"end":86696018,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_BUG_1.png","crunched":0,"start":86696018,"end":86706350,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_BUG_2.png","crunched":0,"start":86706350,"end":86717915,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_C7_1.png","crunched":0,"start":86717915,"end":86727217,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_C7_2.png","crunched":0,"start":86727217,"end":86736495,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CL_1.png","crunched":0,"start":86736495,"end":86745815,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CL_2.png","crunched":0,"start":86745815,"end":86754603,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CR_1.png","crunched":0,"start":86754603,"end":86763337,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CR_2.png","crunched":0,"start":86763337,"end":86772746,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CYP_1.png","crunched":0,"start":86772746,"end":86781505,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CYP_2.png","crunched":0,"start":86781505,"end":86790282,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_D2_1.png","crunched":0,"start":86790282,"end":86799011,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_D2_2.png","crunched":0,"start":86799011,"end":86807795,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DBD_1.png","crunched":0,"start":86807795,"end":86816921,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DBD_2.png","crunched":0,"start":86816921,"end":86826293,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DS_1.png","crunched":0,"start":86826293,"end":86834188,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DS_2.png","crunched":0,"start":86834188,"end":86842108,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DTD_1.png","crunched":0,"start":86842108,"end":86850138,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DTD_2.png","crunched":0,"start":86850138,"end":86858270,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_EG_1.png","crunched":0,"start":86858270,"end":86864113,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_EG_2.png","crunched":0,"start":86864113,"end":86870203,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_FO_1.png","crunched":0,"start":86870203,"end":86879529,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_FO_2.png","crunched":0,"start":86879529,"end":86889170,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_PC_1.png","crunched":0,"start":86889170,"end":86897322,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_PC_2.png","crunched":0,"start":86897322,"end":86905794,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_R_1.png","crunched":0,"start":86905794,"end":86917161,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_R_2.png","crunched":0,"start":86917161,"end":86929147,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SK_1.png","crunched":0,"start":86929147,"end":86939612,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SK_2.png","crunched":0,"start":86939612,"end":86949959,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STP_1.png","crunched":0,"start":86949959,"end":86958564,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STP_2.png","crunched":0,"start":86958564,"end":86967173,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STS_1.png","crunched":0,"start":86967173,"end":86976632,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STS_2.png","crunched":0,"start":86976632,"end":86986803,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SV_1.png","crunched":0,"start":86986803,"end":86996417,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SV_2.png","crunched":0,"start":86996417,"end":87006664,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TBoI_1.png","crunched":0,"start":87006664,"end":87014742,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TBoI_2.png","crunched":0,"start":87014742,"end":87022481,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TW_1.png","crunched":0,"start":87022481,"end":87031690,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TW_2.png","crunched":0,"start":87031690,"end":87040775,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_VS_1.png","crunched":0,"start":87040775,"end":87048237,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_VS_2.png","crunched":0,"start":87048237,"end":87057389,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_WF_1.png","crunched":0,"start":87057389,"end":87065997,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_WF_2.png","crunched":0,"start":87065997,"end":87076145,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_XR_1.png","crunched":0,"start":87076145,"end":87085954,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_XR_2.png","crunched":0,"start":87085954,"end":87095694,"audio":false},{"filename":"/resources/textures/1x/gamepad_ui.png","crunched":0,"start":87095694,"end":87136811,"audio":false},{"filename":"/resources/textures/1x/icons.png","crunched":0,"start":87136811,"end":87150323,"audio":false},{"filename":"/resources/textures/1x/localthunk-logo.png","crunched":0,"start":87150323,"end":87308143,"audio":false},{"filename":"/resources/textures/1x/playstack-logo.png","crunched":0,"start":87308143,"end":87481930,"audio":false},{"filename":"/resources/textures/1x/stickers.png","crunched":0,"start":87481930,"end":87491405,"audio":false},{"filename":"/resources/textures/1x/tags.png","crunched":0,"start":87491405,"end":87502198,"audio":false},{"filename":"/resources/textures/1x/ui_assets.png","crunched":0,"start":87502198,"end":87503793,"audio":false},{"filename":"/resources/textures/1x/ui_assets_opt2.png","crunched":0,"start":87503793,"end":87505373,"audio":false},{"filename":"/resources/textures/2x/8BitDeck.png","crunched":0,"start":87505373,"end":87665511,"audio":false},{"filename":"/resources/textures/2x/8BitDeck_opt2.png","crunched":0,"start":87665511,"end":87835172,"audio":false},{"filename":"/resources/textures/2x/BlindChips.png","crunched":0,"start":87835172,"end":88338338,"audio":false},{"filename":"/resources/textures/2x/Enhancers.png","crunched":0,"start":88338338,"end":88485380,"audio":false},{"filename":"/resources/textures/2x/Jokers.png","crunched":0,"start":88485380,"end":89876494,"audio":false},{"filename":"/resources/textures/2x/ShopSignAnimation.png","crunched":0,"start":89876494,"end":89912313,"audio":false},{"filename":"/resources/textures/2x/Tarots.png","crunched":0,"start":89912313,"end":90197620,"audio":false},{"filename":"/resources/textures/2x/Vouchers.png","crunched":0,"start":90197620,"end":90413624,"audio":false},{"filename":"/resources/textures/2x/balatro.png","crunched":0,"start":90413624,"end":90491439,"audio":false},{"filename":"/resources/textures/2x/balatro_alt.png","crunched":0,"start":90491439,"end":90558345,"audio":false},{"filename":"/resources/textures/2x/boosters.png","crunched":0,"start":90558345,"end":90893544,"audio":false},{"filename":"/resources/textures/2x/chips.png","crunched":0,"start":90893544,"end":90907210,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AC_1.png","crunched":0,"start":90907210,"end":90924525,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AC_2.png","crunched":0,"start":90924525,"end":90941877,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AU_1.png","crunched":0,"start":90941877,"end":90957569,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AU_2.png","crunched":0,"start":90957569,"end":90974726,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_BUG_1.png","crunched":0,"start":90974726,"end":90993700,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_BUG_2.png","crunched":0,"start":90993700,"end":91013861,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_C7_1.png","crunched":0,"start":91013861,"end":91031310,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_C7_2.png","crunched":0,"start":91031310,"end":91049048,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CL_1.png","crunched":0,"start":91049048,"end":91066968,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CL_2.png","crunched":0,"start":91066968,"end":91083999,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CR_1.png","crunched":0,"start":91083999,"end":91100856,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CR_2.png","crunched":0,"start":91100856,"end":91118307,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CYP_1.png","crunched":0,"start":91118307,"end":91136213,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CYP_2.png","crunched":0,"start":91136213,"end":91154062,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_D2_1.png","crunched":0,"start":91154062,"end":91170966,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_D2_2.png","crunched":0,"start":91170966,"end":91187924,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DBD_1.png","crunched":0,"start":91187924,"end":91205525,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DBD_2.png","crunched":0,"start":91205525,"end":91223331,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DS_1.png","crunched":0,"start":91223331,"end":91239946,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DS_2.png","crunched":0,"start":91239946,"end":91256588,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DTD_1.png","crunched":0,"start":91256588,"end":91272203,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DTD_2.png","crunched":0,"start":91272203,"end":91287975,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_EG_1.png","crunched":0,"start":91287975,"end":91301466,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_EG_2.png","crunched":0,"start":91301466,"end":91315304,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_FO_1.png","crunched":0,"start":91315304,"end":91333203,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_FO_2.png","crunched":0,"start":91333203,"end":91351541,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_PC_1.png","crunched":0,"start":91351541,"end":91368561,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_PC_2.png","crunched":0,"start":91368561,"end":91385604,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_R_1.png","crunched":0,"start":91385604,"end":91406212,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_R_2.png","crunched":0,"start":91406212,"end":91428024,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SK_1.png","crunched":0,"start":91428024,"end":91447638,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SK_2.png","crunched":0,"start":91447638,"end":91466308,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STP_1.png","crunched":0,"start":91466308,"end":91483267,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STP_2.png","crunched":0,"start":91483267,"end":91500264,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STS_1.png","crunched":0,"start":91500264,"end":91518318,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STS_2.png","crunched":0,"start":91518318,"end":91537606,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SV_1.png","crunched":0,"start":91537606,"end":91555238,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SV_2.png","crunched":0,"start":91555238,"end":91573510,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TBoI_1.png","crunched":0,"start":91573510,"end":91589916,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TBoI_2.png","crunched":0,"start":91589916,"end":91606300,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TW_1.png","crunched":0,"start":91606300,"end":91623512,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TW_2.png","crunched":0,"start":91623512,"end":91640704,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_VS_1.png","crunched":0,"start":91640704,"end":91656243,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_VS_2.png","crunched":0,"start":91656243,"end":91673465,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_WF_1.png","crunched":0,"start":91673465,"end":91691000,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_WF_2.png","crunched":0,"start":91691000,"end":91709943,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_XR_1.png","crunched":0,"start":91709943,"end":91728581,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_XR_2.png","crunched":0,"start":91728581,"end":91746299,"audio":false},{"filename":"/resources/textures/2x/gamepad_ui.png","crunched":0,"start":91746299,"end":91864118,"audio":false},{"filename":"/resources/textures/2x/icons.png","crunched":0,"start":91864118,"end":91896391,"audio":false},{"filename":"/resources/textures/2x/localthunk-logo.png","crunched":0,"start":91896391,"end":92397141,"audio":false},{"filename":"/resources/textures/2x/playstack-logo.png","crunched":0,"start":92397141,"end":92855725,"audio":false},{"filename":"/resources/textures/2x/stickers.png","crunched":0,"start":92855725,"end":92883683,"audio":false},{"filename":"/resources/textures/2x/tags.png","crunched":0,"start":92883683,"end":92904156,"audio":false},{"filename":"/resources/textures/2x/ui_assets.png","crunched":0,"start":92904156,"end":92907591,"audio":false},{"filename":"/resources/textures/2x/ui_assets_opt2.png","crunched":0,"start":92907591,"end":92911026,"audio":false},{"filename":"/resources/textures/README.txt","crunched":0,"start":92911026,"end":92911455,"audio":false},{"filename":"/tag.lua","crunched":0,"start":92911455,"end":92936594,"audio":false},{"filename":"/version.jkr","crunched":0,"start":92936594,"end":92936629,"audio":false}]});
})();
