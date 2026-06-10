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
                total,
                50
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
  loadPackage({"package_uuid":"540773cc-e7b7-4cda-85fa-1987ae4ccbf6","remote_package_size":92947938,"files":[{"filename":"/back.lua","crunched":0,"start":0,"end":12555,"audio":false},{"filename":"/blind.lua","crunched":0,"start":12555,"end":40089,"audio":false},{"filename":"/card.lua","crunched":0,"start":40089,"end":282640,"audio":false},{"filename":"/card_character.lua","crunched":0,"start":282640,"end":287998,"audio":false},{"filename":"/cardarea.lua","crunched":0,"start":287998,"end":320080,"audio":false},{"filename":"/challenges.lua","crunched":0,"start":320080,"end":344012,"audio":false},{"filename":"/conf.lua","crunched":0,"start":344012,"end":344296,"audio":false},{"filename":"/engine/animatedsprite.lua","crunched":0,"start":344296,"end":347568,"audio":false},{"filename":"/engine/controller.lua","crunched":0,"start":347568,"end":408222,"audio":false},{"filename":"/engine/event.lua","crunched":0,"start":408222,"end":415256,"audio":false},{"filename":"/engine/http_manager.lua","crunched":0,"start":415256,"end":415926,"audio":false},{"filename":"/engine/moveable.lua","crunched":0,"start":415926,"end":436457,"audio":false},{"filename":"/engine/node.lua","crunched":0,"start":436457,"end":452174,"audio":false},{"filename":"/engine/object.lua","crunched":0,"start":452174,"end":452840,"audio":false},{"filename":"/engine/particles.lua","crunched":0,"start":452840,"end":459435,"audio":false},{"filename":"/engine/profile.lua","crunched":0,"start":459435,"end":464008,"audio":false},{"filename":"/engine/save_manager.lua","crunched":0,"start":464008,"end":467802,"audio":false},{"filename":"/engine/sound_manager.lua","crunched":0,"start":467802,"end":474730,"audio":false},{"filename":"/engine/sprite.lua","crunched":0,"start":474730,"end":482696,"audio":false},{"filename":"/engine/string_packer.lua","crunched":0,"start":482696,"end":485476,"audio":false},{"filename":"/engine/text.lua","crunched":0,"start":485476,"end":500432,"audio":false},{"filename":"/engine/ui.lua","crunched":0,"start":500432,"end":545729,"audio":false},{"filename":"/functions/UI_definitions.lua","crunched":0,"start":545729,"end":897972,"audio":false},{"filename":"/functions/button_callbacks.lua","crunched":0,"start":897972,"end":1015462,"audio":false},{"filename":"/functions/common_events.lua","crunched":0,"start":1015462,"end":1146616,"audio":false},{"filename":"/functions/misc_functions.lua","crunched":0,"start":1146616,"end":1220488,"audio":false},{"filename":"/functions/state_events.lua","crunched":0,"start":1220488,"end":1296644,"audio":false},{"filename":"/functions/test_functions.lua","crunched":0,"start":1296644,"end":1304793,"audio":false},{"filename":"/game.lua","crunched":0,"start":1304793,"end":1542914,"audio":false},{"filename":"/globals.lua","crunched":0,"start":1542914,"end":1559610,"audio":false},{"filename":"/localization/de.lua","crunched":0,"start":1559610,"end":1714291,"audio":false},{"filename":"/localization/en-us.lua","crunched":0,"start":1714291,"end":1861098,"audio":false},{"filename":"/localization/es_419.lua","crunched":0,"start":1861098,"end":2014660,"audio":false},{"filename":"/localization/es_ES.lua","crunched":0,"start":2014660,"end":2168330,"audio":false},{"filename":"/localization/fr.lua","crunched":0,"start":2168330,"end":2325880,"audio":false},{"filename":"/localization/id.lua","crunched":0,"start":2325880,"end":2477537,"audio":false},{"filename":"/localization/it.lua","crunched":0,"start":2477537,"end":2629403,"audio":false},{"filename":"/localization/ja.lua","crunched":0,"start":2629403,"end":2797800,"audio":false},{"filename":"/localization/ko.lua","crunched":0,"start":2797800,"end":2957873,"audio":false},{"filename":"/localization/nl.lua","crunched":0,"start":2957873,"end":3110644,"audio":false},{"filename":"/localization/pl.lua","crunched":0,"start":3110644,"end":3265530,"audio":false},{"filename":"/localization/pt_BR.lua","crunched":0,"start":3265530,"end":3418912,"audio":false},{"filename":"/localization/ru.lua","crunched":0,"start":3418912,"end":3600783,"audio":false},{"filename":"/localization/zh_CN.lua","crunched":0,"start":3600783,"end":3748190,"audio":false},{"filename":"/localization/zh_TW.lua","crunched":0,"start":3748190,"end":3895232,"audio":false},{"filename":"/main.lua","crunched":0,"start":3895232,"end":3910974,"audio":false},{"filename":"/resources/.DS_Store","crunched":0,"start":3910974,"end":3917122,"audio":false},{"filename":"/resources/fonts/GoNotoCJKCore.ttf","crunched":0,"start":3917122,"end":22417094,"audio":false},{"filename":"/resources/fonts/GoNotoCurrent-Bold.ttf","crunched":0,"start":22417094,"end":36951138,"audio":false},{"filename":"/resources/fonts/NotoSans-Bold.ttf","crunched":0,"start":36951138,"end":37533742,"audio":false},{"filename":"/resources/fonts/NotoSansJP-Bold.ttf","crunched":0,"start":37533742,"end":43261570,"audio":false},{"filename":"/resources/fonts/NotoSansKR-Bold.ttf","crunched":0,"start":43261570,"end":49452394,"audio":false},{"filename":"/resources/fonts/NotoSansSC-Bold.ttf","crunched":0,"start":49452394,"end":60002510,"audio":false},{"filename":"/resources/fonts/NotoSansTC-Bold.ttf","crunched":0,"start":60002510,"end":67107822,"audio":false},{"filename":"/resources/fonts/m6x11plus.ttf","crunched":0,"start":67107822,"end":67142887,"audio":false},{"filename":"/resources/gamecontrollerdb.txt","crunched":0,"start":67142887,"end":67540711,"audio":false},{"filename":"/resources/shaders/CRT.fs","crunched":0,"start":67540711,"end":67547981,"audio":false},{"filename":"/resources/shaders/background.fs","crunched":0,"start":67547981,"end":67550501,"audio":false},{"filename":"/resources/shaders/booster.fs","crunched":0,"start":67550501,"end":67555824,"audio":false},{"filename":"/resources/shaders/debuff.fs","crunched":0,"start":67555824,"end":67560988,"audio":false},{"filename":"/resources/shaders/dissolve.fs","crunched":0,"start":67560988,"end":67565257,"audio":false},{"filename":"/resources/shaders/flame.fs","crunched":0,"start":67565257,"end":67568106,"audio":false},{"filename":"/resources/shaders/flash.fs","crunched":0,"start":67568106,"end":67569007,"audio":false},{"filename":"/resources/shaders/foil.fs","crunched":0,"start":67569007,"end":67574942,"audio":false},{"filename":"/resources/shaders/gold_seal.fs","crunched":0,"start":67574942,"end":67575743,"audio":false},{"filename":"/resources/shaders/holo.fs","crunched":0,"start":67575743,"end":67581750,"audio":false},{"filename":"/resources/shaders/hologram.fs","crunched":0,"start":67581750,"end":67587512,"audio":false},{"filename":"/resources/shaders/negative.fs","crunched":0,"start":67587512,"end":67592406,"audio":false},{"filename":"/resources/shaders/negative_shine.fs","crunched":0,"start":67592406,"end":67597316,"audio":false},{"filename":"/resources/shaders/played.fs","crunched":0,"start":67597316,"end":67602106,"audio":false},{"filename":"/resources/shaders/polychrome.fs","crunched":0,"start":67602106,"end":67607932,"audio":false},{"filename":"/resources/shaders/skew.fs","crunched":0,"start":67607932,"end":67608603,"audio":false},{"filename":"/resources/shaders/splash.fs","crunched":0,"start":67608603,"end":67611210,"audio":false},{"filename":"/resources/shaders/vortex.fs","crunched":0,"start":67611210,"end":67612021,"audio":false},{"filename":"/resources/shaders/voucher.fs","crunched":0,"start":67612021,"end":67616850,"audio":false},{"filename":"/resources/sounds/ambientFire1.ogg","crunched":0,"start":67616850,"end":68095181,"audio":true},{"filename":"/resources/sounds/ambientFire2.ogg","crunched":0,"start":68095181,"end":68603678,"audio":true},{"filename":"/resources/sounds/ambientFire3.ogg","crunched":0,"start":68603678,"end":69107235,"audio":true},{"filename":"/resources/sounds/ambientOrgan1.ogg","crunched":0,"start":69107235,"end":69488188,"audio":true},{"filename":"/resources/sounds/button.ogg","crunched":0,"start":69488188,"end":69496321,"audio":true},{"filename":"/resources/sounds/cancel.ogg","crunched":0,"start":69496321,"end":69506401,"audio":true},{"filename":"/resources/sounds/card1.ogg","crunched":0,"start":69506401,"end":69520339,"audio":true},{"filename":"/resources/sounds/card3.ogg","crunched":0,"start":69520339,"end":69532211,"audio":true},{"filename":"/resources/sounds/cardFan2.ogg","crunched":0,"start":69532211,"end":69548680,"audio":true},{"filename":"/resources/sounds/cardSlide1.ogg","crunched":0,"start":69548680,"end":69559608,"audio":true},{"filename":"/resources/sounds/cardSlide2.ogg","crunched":0,"start":69559608,"end":69569491,"audio":true},{"filename":"/resources/sounds/chips1.ogg","crunched":0,"start":69569491,"end":69578475,"audio":true},{"filename":"/resources/sounds/chips2.ogg","crunched":0,"start":69578475,"end":69590592,"audio":true},{"filename":"/resources/sounds/coin1.ogg","crunched":0,"start":69590592,"end":69601901,"audio":true},{"filename":"/resources/sounds/coin2.ogg","crunched":0,"start":69601901,"end":69611627,"audio":true},{"filename":"/resources/sounds/coin3.ogg","crunched":0,"start":69611627,"end":69623290,"audio":true},{"filename":"/resources/sounds/coin4.ogg","crunched":0,"start":69623290,"end":69633815,"audio":true},{"filename":"/resources/sounds/coin5.ogg","crunched":0,"start":69633815,"end":69646917,"audio":true},{"filename":"/resources/sounds/coin6.ogg","crunched":0,"start":69646917,"end":69664968,"audio":true},{"filename":"/resources/sounds/coin7.ogg","crunched":0,"start":69664968,"end":69676283,"audio":true},{"filename":"/resources/sounds/crumple1.ogg","crunched":0,"start":69676283,"end":69690467,"audio":true},{"filename":"/resources/sounds/crumple2.ogg","crunched":0,"start":69690467,"end":69704803,"audio":true},{"filename":"/resources/sounds/crumple3.ogg","crunched":0,"start":69704803,"end":69718087,"audio":true},{"filename":"/resources/sounds/crumple4.ogg","crunched":0,"start":69718087,"end":69731219,"audio":true},{"filename":"/resources/sounds/crumple5.ogg","crunched":0,"start":69731219,"end":69745025,"audio":true},{"filename":"/resources/sounds/crumpleLong1.ogg","crunched":0,"start":69745025,"end":69796163,"audio":true},{"filename":"/resources/sounds/crumpleLong2.ogg","crunched":0,"start":69796163,"end":69850905,"audio":true},{"filename":"/resources/sounds/explosion1.ogg","crunched":0,"start":69850905,"end":69899331,"audio":true},{"filename":"/resources/sounds/explosion_buildup1.ogg","crunched":0,"start":69899331,"end":69931182,"audio":true},{"filename":"/resources/sounds/explosion_release1.ogg","crunched":0,"start":69931182,"end":69963180,"audio":true},{"filename":"/resources/sounds/foil1.ogg","crunched":0,"start":69963180,"end":69971946,"audio":true},{"filename":"/resources/sounds/foil2.ogg","crunched":0,"start":69971946,"end":69981488,"audio":true},{"filename":"/resources/sounds/generic1.ogg","crunched":0,"start":69981488,"end":69988623,"audio":true},{"filename":"/resources/sounds/glass1.ogg","crunched":0,"start":69988623,"end":70005577,"audio":true},{"filename":"/resources/sounds/glass2.ogg","crunched":0,"start":70005577,"end":70022374,"audio":true},{"filename":"/resources/sounds/glass3.ogg","crunched":0,"start":70022374,"end":70038946,"audio":true},{"filename":"/resources/sounds/glass4.ogg","crunched":0,"start":70038946,"end":70056450,"audio":true},{"filename":"/resources/sounds/glass5.ogg","crunched":0,"start":70056450,"end":70073585,"audio":true},{"filename":"/resources/sounds/glass6.ogg","crunched":0,"start":70073585,"end":70091630,"audio":true},{"filename":"/resources/sounds/gold_seal.ogg","crunched":0,"start":70091630,"end":70104914,"audio":true},{"filename":"/resources/sounds/gong.ogg","crunched":0,"start":70104914,"end":70123059,"audio":true},{"filename":"/resources/sounds/highlight1.ogg","crunched":0,"start":70123059,"end":70130246,"audio":true},{"filename":"/resources/sounds/highlight2.ogg","crunched":0,"start":70130246,"end":70143630,"audio":true},{"filename":"/resources/sounds/holo1.ogg","crunched":0,"start":70143630,"end":70156185,"audio":true},{"filename":"/resources/sounds/introPad1.ogg","crunched":0,"start":70156185,"end":70490203,"audio":true},{"filename":"/resources/sounds/magic_crumple.ogg","crunched":0,"start":70490203,"end":70576332,"audio":true},{"filename":"/resources/sounds/magic_crumple2.ogg","crunched":0,"start":70576332,"end":70611662,"audio":true},{"filename":"/resources/sounds/magic_crumple3.ogg","crunched":0,"start":70611662,"end":70636092,"audio":true},{"filename":"/resources/sounds/multhit1.ogg","crunched":0,"start":70636092,"end":70648174,"audio":true},{"filename":"/resources/sounds/multhit2.ogg","crunched":0,"start":70648174,"end":70663126,"audio":true},{"filename":"/resources/sounds/music1.ogg","crunched":0,"start":70663126,"end":73601868,"audio":true},{"filename":"/resources/sounds/music2.ogg","crunched":0,"start":73601868,"end":76217137,"audio":true},{"filename":"/resources/sounds/music3.ogg","crunched":0,"start":76217137,"end":78728195,"audio":true},{"filename":"/resources/sounds/music4.ogg","crunched":0,"start":78728195,"end":81536592,"audio":true},{"filename":"/resources/sounds/music5.ogg","crunched":0,"start":81536592,"end":84382420,"audio":true},{"filename":"/resources/sounds/negative.ogg","crunched":0,"start":84382420,"end":84395618,"audio":true},{"filename":"/resources/sounds/other1.ogg","crunched":0,"start":84395618,"end":84407766,"audio":true},{"filename":"/resources/sounds/paper1.ogg","crunched":0,"start":84407766,"end":84413038,"audio":true},{"filename":"/resources/sounds/polychrome1.ogg","crunched":0,"start":84413038,"end":84443059,"audio":true},{"filename":"/resources/sounds/slice1.ogg","crunched":0,"start":84443059,"end":84451556,"audio":true},{"filename":"/resources/sounds/splash_buildup.ogg","crunched":0,"start":84451556,"end":84791115,"audio":true},{"filename":"/resources/sounds/tarot1.ogg","crunched":0,"start":84791115,"end":84800236,"audio":true},{"filename":"/resources/sounds/tarot2.ogg","crunched":0,"start":84800236,"end":84811058,"audio":true},{"filename":"/resources/sounds/timpani.ogg","crunched":0,"start":84811058,"end":84825249,"audio":true},{"filename":"/resources/sounds/voice1.ogg","crunched":0,"start":84825249,"end":84832333,"audio":true},{"filename":"/resources/sounds/voice10.ogg","crunched":0,"start":84832333,"end":84839424,"audio":true},{"filename":"/resources/sounds/voice11.ogg","crunched":0,"start":84839424,"end":84846413,"audio":true},{"filename":"/resources/sounds/voice2.ogg","crunched":0,"start":84846413,"end":84853433,"audio":true},{"filename":"/resources/sounds/voice3.ogg","crunched":0,"start":84853433,"end":84860532,"audio":true},{"filename":"/resources/sounds/voice4.ogg","crunched":0,"start":84860532,"end":84867895,"audio":true},{"filename":"/resources/sounds/voice5.ogg","crunched":0,"start":84867895,"end":84875090,"audio":true},{"filename":"/resources/sounds/voice6.ogg","crunched":0,"start":84875090,"end":84882209,"audio":true},{"filename":"/resources/sounds/voice7.ogg","crunched":0,"start":84882209,"end":84889270,"audio":true},{"filename":"/resources/sounds/voice8.ogg","crunched":0,"start":84889270,"end":84896434,"audio":true},{"filename":"/resources/sounds/voice9.ogg","crunched":0,"start":84896434,"end":84903600,"audio":true},{"filename":"/resources/sounds/whoosh.ogg","crunched":0,"start":84903600,"end":84913512,"audio":true},{"filename":"/resources/sounds/whoosh1.ogg","crunched":0,"start":84913512,"end":84926414,"audio":true},{"filename":"/resources/sounds/whoosh2.ogg","crunched":0,"start":84926414,"end":84939262,"audio":true},{"filename":"/resources/sounds/whoosh_long.ogg","crunched":0,"start":84939262,"end":85053443,"audio":true},{"filename":"/resources/sounds/win.ogg","crunched":0,"start":85053443,"end":85090009,"audio":true},{"filename":"/resources/textures/1x/8BitDeck.png","crunched":0,"start":85090009,"end":85151148,"audio":false},{"filename":"/resources/textures/1x/8BitDeck_opt2.png","crunched":0,"start":85151148,"end":85223683,"audio":false},{"filename":"/resources/textures/1x/BlindChips.png","crunched":0,"start":85223683,"end":85403558,"audio":false},{"filename":"/resources/textures/1x/Enhancers.png","crunched":0,"start":85403558,"end":85482909,"audio":false},{"filename":"/resources/textures/1x/Jokers.png","crunched":0,"start":85482909,"end":86148160,"audio":false},{"filename":"/resources/textures/1x/ShopSignAnimation.png","crunched":0,"start":86148160,"end":86162316,"audio":false},{"filename":"/resources/textures/1x/Tarots.png","crunched":0,"start":86162316,"end":86293988,"audio":false},{"filename":"/resources/textures/1x/Vouchers.png","crunched":0,"start":86293988,"end":86387732,"audio":false},{"filename":"/resources/textures/1x/balatro.png","crunched":0,"start":86387732,"end":86431270,"audio":false},{"filename":"/resources/textures/1x/balatro_alt.png","crunched":0,"start":86431270,"end":86466090,"audio":false},{"filename":"/resources/textures/1x/boosters.png","crunched":0,"start":86466090,"end":86665887,"audio":false},{"filename":"/resources/textures/1x/chips.png","crunched":0,"start":86665887,"end":86673126,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AC_1.png","crunched":0,"start":86673126,"end":86681954,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AC_2.png","crunched":0,"start":86681954,"end":86690780,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AU_1.png","crunched":0,"start":86690780,"end":86698139,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AU_2.png","crunched":0,"start":86698139,"end":86707277,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_BUG_1.png","crunched":0,"start":86707277,"end":86717609,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_BUG_2.png","crunched":0,"start":86717609,"end":86729174,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_C7_1.png","crunched":0,"start":86729174,"end":86738476,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_C7_2.png","crunched":0,"start":86738476,"end":86747754,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CL_1.png","crunched":0,"start":86747754,"end":86757074,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CL_2.png","crunched":0,"start":86757074,"end":86765862,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CR_1.png","crunched":0,"start":86765862,"end":86774596,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CR_2.png","crunched":0,"start":86774596,"end":86784005,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CYP_1.png","crunched":0,"start":86784005,"end":86792764,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CYP_2.png","crunched":0,"start":86792764,"end":86801541,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_D2_1.png","crunched":0,"start":86801541,"end":86810270,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_D2_2.png","crunched":0,"start":86810270,"end":86819054,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DBD_1.png","crunched":0,"start":86819054,"end":86828180,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DBD_2.png","crunched":0,"start":86828180,"end":86837552,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DS_1.png","crunched":0,"start":86837552,"end":86845447,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DS_2.png","crunched":0,"start":86845447,"end":86853367,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DTD_1.png","crunched":0,"start":86853367,"end":86861397,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DTD_2.png","crunched":0,"start":86861397,"end":86869529,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_EG_1.png","crunched":0,"start":86869529,"end":86875372,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_EG_2.png","crunched":0,"start":86875372,"end":86881462,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_FO_1.png","crunched":0,"start":86881462,"end":86890788,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_FO_2.png","crunched":0,"start":86890788,"end":86900429,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_PC_1.png","crunched":0,"start":86900429,"end":86908581,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_PC_2.png","crunched":0,"start":86908581,"end":86917053,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_R_1.png","crunched":0,"start":86917053,"end":86928420,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_R_2.png","crunched":0,"start":86928420,"end":86940406,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SK_1.png","crunched":0,"start":86940406,"end":86950871,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SK_2.png","crunched":0,"start":86950871,"end":86961218,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STP_1.png","crunched":0,"start":86961218,"end":86969823,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STP_2.png","crunched":0,"start":86969823,"end":86978432,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STS_1.png","crunched":0,"start":86978432,"end":86987891,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STS_2.png","crunched":0,"start":86987891,"end":86998062,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SV_1.png","crunched":0,"start":86998062,"end":87007676,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SV_2.png","crunched":0,"start":87007676,"end":87017923,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TBoI_1.png","crunched":0,"start":87017923,"end":87026001,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TBoI_2.png","crunched":0,"start":87026001,"end":87033740,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TW_1.png","crunched":0,"start":87033740,"end":87042949,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TW_2.png","crunched":0,"start":87042949,"end":87052034,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_VS_1.png","crunched":0,"start":87052034,"end":87059496,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_VS_2.png","crunched":0,"start":87059496,"end":87068648,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_WF_1.png","crunched":0,"start":87068648,"end":87077256,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_WF_2.png","crunched":0,"start":87077256,"end":87087404,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_XR_1.png","crunched":0,"start":87087404,"end":87097213,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_XR_2.png","crunched":0,"start":87097213,"end":87106953,"audio":false},{"filename":"/resources/textures/1x/gamepad_ui.png","crunched":0,"start":87106953,"end":87148070,"audio":false},{"filename":"/resources/textures/1x/icons.png","crunched":0,"start":87148070,"end":87161582,"audio":false},{"filename":"/resources/textures/1x/localthunk-logo.png","crunched":0,"start":87161582,"end":87319402,"audio":false},{"filename":"/resources/textures/1x/playstack-logo.png","crunched":0,"start":87319402,"end":87493189,"audio":false},{"filename":"/resources/textures/1x/stickers.png","crunched":0,"start":87493189,"end":87502664,"audio":false},{"filename":"/resources/textures/1x/tags.png","crunched":0,"start":87502664,"end":87513457,"audio":false},{"filename":"/resources/textures/1x/ui_assets.png","crunched":0,"start":87513457,"end":87515052,"audio":false},{"filename":"/resources/textures/1x/ui_assets_opt2.png","crunched":0,"start":87515052,"end":87516632,"audio":false},{"filename":"/resources/textures/2x/8BitDeck.png","crunched":0,"start":87516632,"end":87676770,"audio":false},{"filename":"/resources/textures/2x/8BitDeck_opt2.png","crunched":0,"start":87676770,"end":87846431,"audio":false},{"filename":"/resources/textures/2x/BlindChips.png","crunched":0,"start":87846431,"end":88349597,"audio":false},{"filename":"/resources/textures/2x/Enhancers.png","crunched":0,"start":88349597,"end":88496639,"audio":false},{"filename":"/resources/textures/2x/Jokers.png","crunched":0,"start":88496639,"end":89887753,"audio":false},{"filename":"/resources/textures/2x/ShopSignAnimation.png","crunched":0,"start":89887753,"end":89923572,"audio":false},{"filename":"/resources/textures/2x/Tarots.png","crunched":0,"start":89923572,"end":90208879,"audio":false},{"filename":"/resources/textures/2x/Vouchers.png","crunched":0,"start":90208879,"end":90424883,"audio":false},{"filename":"/resources/textures/2x/balatro.png","crunched":0,"start":90424883,"end":90502698,"audio":false},{"filename":"/resources/textures/2x/balatro_alt.png","crunched":0,"start":90502698,"end":90569604,"audio":false},{"filename":"/resources/textures/2x/boosters.png","crunched":0,"start":90569604,"end":90904803,"audio":false},{"filename":"/resources/textures/2x/chips.png","crunched":0,"start":90904803,"end":90918469,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AC_1.png","crunched":0,"start":90918469,"end":90935784,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AC_2.png","crunched":0,"start":90935784,"end":90953136,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AU_1.png","crunched":0,"start":90953136,"end":90968828,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AU_2.png","crunched":0,"start":90968828,"end":90985985,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_BUG_1.png","crunched":0,"start":90985985,"end":91004959,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_BUG_2.png","crunched":0,"start":91004959,"end":91025120,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_C7_1.png","crunched":0,"start":91025120,"end":91042569,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_C7_2.png","crunched":0,"start":91042569,"end":91060307,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CL_1.png","crunched":0,"start":91060307,"end":91078227,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CL_2.png","crunched":0,"start":91078227,"end":91095258,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CR_1.png","crunched":0,"start":91095258,"end":91112115,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CR_2.png","crunched":0,"start":91112115,"end":91129566,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CYP_1.png","crunched":0,"start":91129566,"end":91147472,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CYP_2.png","crunched":0,"start":91147472,"end":91165321,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_D2_1.png","crunched":0,"start":91165321,"end":91182225,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_D2_2.png","crunched":0,"start":91182225,"end":91199183,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DBD_1.png","crunched":0,"start":91199183,"end":91216784,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DBD_2.png","crunched":0,"start":91216784,"end":91234590,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DS_1.png","crunched":0,"start":91234590,"end":91251205,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DS_2.png","crunched":0,"start":91251205,"end":91267847,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DTD_1.png","crunched":0,"start":91267847,"end":91283462,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DTD_2.png","crunched":0,"start":91283462,"end":91299234,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_EG_1.png","crunched":0,"start":91299234,"end":91312725,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_EG_2.png","crunched":0,"start":91312725,"end":91326563,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_FO_1.png","crunched":0,"start":91326563,"end":91344462,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_FO_2.png","crunched":0,"start":91344462,"end":91362800,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_PC_1.png","crunched":0,"start":91362800,"end":91379820,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_PC_2.png","crunched":0,"start":91379820,"end":91396863,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_R_1.png","crunched":0,"start":91396863,"end":91417471,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_R_2.png","crunched":0,"start":91417471,"end":91439283,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SK_1.png","crunched":0,"start":91439283,"end":91458897,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SK_2.png","crunched":0,"start":91458897,"end":91477567,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STP_1.png","crunched":0,"start":91477567,"end":91494526,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STP_2.png","crunched":0,"start":91494526,"end":91511523,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STS_1.png","crunched":0,"start":91511523,"end":91529577,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STS_2.png","crunched":0,"start":91529577,"end":91548865,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SV_1.png","crunched":0,"start":91548865,"end":91566497,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SV_2.png","crunched":0,"start":91566497,"end":91584769,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TBoI_1.png","crunched":0,"start":91584769,"end":91601175,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TBoI_2.png","crunched":0,"start":91601175,"end":91617559,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TW_1.png","crunched":0,"start":91617559,"end":91634771,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TW_2.png","crunched":0,"start":91634771,"end":91651963,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_VS_1.png","crunched":0,"start":91651963,"end":91667502,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_VS_2.png","crunched":0,"start":91667502,"end":91684724,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_WF_1.png","crunched":0,"start":91684724,"end":91702259,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_WF_2.png","crunched":0,"start":91702259,"end":91721202,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_XR_1.png","crunched":0,"start":91721202,"end":91739840,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_XR_2.png","crunched":0,"start":91739840,"end":91757558,"audio":false},{"filename":"/resources/textures/2x/gamepad_ui.png","crunched":0,"start":91757558,"end":91875377,"audio":false},{"filename":"/resources/textures/2x/icons.png","crunched":0,"start":91875377,"end":91907650,"audio":false},{"filename":"/resources/textures/2x/localthunk-logo.png","crunched":0,"start":91907650,"end":92408400,"audio":false},{"filename":"/resources/textures/2x/playstack-logo.png","crunched":0,"start":92408400,"end":92866984,"audio":false},{"filename":"/resources/textures/2x/stickers.png","crunched":0,"start":92866984,"end":92894942,"audio":false},{"filename":"/resources/textures/2x/tags.png","crunched":0,"start":92894942,"end":92915415,"audio":false},{"filename":"/resources/textures/2x/ui_assets.png","crunched":0,"start":92915415,"end":92918850,"audio":false},{"filename":"/resources/textures/2x/ui_assets_opt2.png","crunched":0,"start":92918850,"end":92922285,"audio":false},{"filename":"/resources/textures/README.txt","crunched":0,"start":92922285,"end":92922714,"audio":false},{"filename":"/tag.lua","crunched":0,"start":92922714,"end":92947853,"audio":false},{"filename":"/version.jkr","crunched":0,"start":92947853,"end":92947938,"audio":false}]});
})();
