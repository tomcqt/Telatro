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
  loadPackage({"package_uuid":"c57cdd60-5de0-4b19-b653-6f670d729e63","remote_package_size":92936619,"files":[{"filename":"/back.lua","crunched":0,"start":0,"end":12555,"audio":false},{"filename":"/blind.lua","crunched":0,"start":12555,"end":40089,"audio":false},{"filename":"/card.lua","crunched":0,"start":40089,"end":282640,"audio":false},{"filename":"/card_character.lua","crunched":0,"start":282640,"end":287998,"audio":false},{"filename":"/cardarea.lua","crunched":0,"start":287998,"end":320080,"audio":false},{"filename":"/challenges.lua","crunched":0,"start":320080,"end":344012,"audio":false},{"filename":"/conf.lua","crunched":0,"start":344012,"end":344222,"audio":false},{"filename":"/engine/animatedsprite.lua","crunched":0,"start":344222,"end":347494,"audio":false},{"filename":"/engine/controller.lua","crunched":0,"start":347494,"end":408148,"audio":false},{"filename":"/engine/event.lua","crunched":0,"start":408148,"end":415182,"audio":false},{"filename":"/engine/http_manager.lua","crunched":0,"start":415182,"end":415852,"audio":false},{"filename":"/engine/moveable.lua","crunched":0,"start":415852,"end":436383,"audio":false},{"filename":"/engine/node.lua","crunched":0,"start":436383,"end":452100,"audio":false},{"filename":"/engine/object.lua","crunched":0,"start":452100,"end":452766,"audio":false},{"filename":"/engine/particles.lua","crunched":0,"start":452766,"end":459361,"audio":false},{"filename":"/engine/profile.lua","crunched":0,"start":459361,"end":463934,"audio":false},{"filename":"/engine/save_manager.lua","crunched":0,"start":463934,"end":467728,"audio":false},{"filename":"/engine/sound_manager.lua","crunched":0,"start":467728,"end":474656,"audio":false},{"filename":"/engine/sprite.lua","crunched":0,"start":474656,"end":482622,"audio":false},{"filename":"/engine/string_packer.lua","crunched":0,"start":482622,"end":485402,"audio":false},{"filename":"/engine/text.lua","crunched":0,"start":485402,"end":500358,"audio":false},{"filename":"/engine/ui.lua","crunched":0,"start":500358,"end":545655,"audio":false},{"filename":"/functions/UI_definitions.lua","crunched":0,"start":545655,"end":897898,"audio":false},{"filename":"/functions/button_callbacks.lua","crunched":0,"start":897898,"end":1015393,"audio":false},{"filename":"/functions/common_events.lua","crunched":0,"start":1015393,"end":1146547,"audio":false},{"filename":"/functions/misc_functions.lua","crunched":0,"start":1146547,"end":1220114,"audio":false},{"filename":"/functions/state_events.lua","crunched":0,"start":1220114,"end":1296076,"audio":false},{"filename":"/functions/test_functions.lua","crunched":0,"start":1296076,"end":1304225,"audio":false},{"filename":"/game.lua","crunched":0,"start":1304225,"end":1541564,"audio":false},{"filename":"/globals.lua","crunched":0,"start":1541564,"end":1558262,"audio":false},{"filename":"/localization/de.lua","crunched":0,"start":1558262,"end":1712943,"audio":false},{"filename":"/localization/en-us.lua","crunched":0,"start":1712943,"end":1859706,"audio":false},{"filename":"/localization/es_419.lua","crunched":0,"start":1859706,"end":2013268,"audio":false},{"filename":"/localization/es_ES.lua","crunched":0,"start":2013268,"end":2166938,"audio":false},{"filename":"/localization/fr.lua","crunched":0,"start":2166938,"end":2324488,"audio":false},{"filename":"/localization/id.lua","crunched":0,"start":2324488,"end":2476145,"audio":false},{"filename":"/localization/it.lua","crunched":0,"start":2476145,"end":2628011,"audio":false},{"filename":"/localization/ja.lua","crunched":0,"start":2628011,"end":2796408,"audio":false},{"filename":"/localization/ko.lua","crunched":0,"start":2796408,"end":2956481,"audio":false},{"filename":"/localization/nl.lua","crunched":0,"start":2956481,"end":3109252,"audio":false},{"filename":"/localization/pl.lua","crunched":0,"start":3109252,"end":3264138,"audio":false},{"filename":"/localization/pt_BR.lua","crunched":0,"start":3264138,"end":3417520,"audio":false},{"filename":"/localization/ru.lua","crunched":0,"start":3417520,"end":3599391,"audio":false},{"filename":"/localization/zh_CN.lua","crunched":0,"start":3599391,"end":3746798,"audio":false},{"filename":"/localization/zh_TW.lua","crunched":0,"start":3746798,"end":3893840,"audio":false},{"filename":"/main.lua","crunched":0,"start":3893840,"end":3905853,"audio":false},{"filename":"/resources/fonts/GoNotoCJKCore.ttf","crunched":0,"start":3905853,"end":22405825,"audio":false},{"filename":"/resources/fonts/GoNotoCurrent-Bold.ttf","crunched":0,"start":22405825,"end":36939869,"audio":false},{"filename":"/resources/fonts/NotoSans-Bold.ttf","crunched":0,"start":36939869,"end":37522473,"audio":false},{"filename":"/resources/fonts/NotoSansJP-Bold.ttf","crunched":0,"start":37522473,"end":43250301,"audio":false},{"filename":"/resources/fonts/NotoSansKR-Bold.ttf","crunched":0,"start":43250301,"end":49441125,"audio":false},{"filename":"/resources/fonts/NotoSansSC-Bold.ttf","crunched":0,"start":49441125,"end":59991241,"audio":false},{"filename":"/resources/fonts/NotoSansTC-Bold.ttf","crunched":0,"start":59991241,"end":67096553,"audio":false},{"filename":"/resources/fonts/m6x11plus.ttf","crunched":0,"start":67096553,"end":67131618,"audio":false},{"filename":"/resources/gamecontrollerdb.txt","crunched":0,"start":67131618,"end":67529442,"audio":false},{"filename":"/resources/shaders/CRT.fs","crunched":0,"start":67529442,"end":67536712,"audio":false},{"filename":"/resources/shaders/background.fs","crunched":0,"start":67536712,"end":67539232,"audio":false},{"filename":"/resources/shaders/booster.fs","crunched":0,"start":67539232,"end":67544555,"audio":false},{"filename":"/resources/shaders/debuff.fs","crunched":0,"start":67544555,"end":67549719,"audio":false},{"filename":"/resources/shaders/dissolve.fs","crunched":0,"start":67549719,"end":67553988,"audio":false},{"filename":"/resources/shaders/flame.fs","crunched":0,"start":67553988,"end":67556837,"audio":false},{"filename":"/resources/shaders/flash.fs","crunched":0,"start":67556837,"end":67557738,"audio":false},{"filename":"/resources/shaders/foil.fs","crunched":0,"start":67557738,"end":67563673,"audio":false},{"filename":"/resources/shaders/gold_seal.fs","crunched":0,"start":67563673,"end":67564474,"audio":false},{"filename":"/resources/shaders/holo.fs","crunched":0,"start":67564474,"end":67570481,"audio":false},{"filename":"/resources/shaders/hologram.fs","crunched":0,"start":67570481,"end":67576243,"audio":false},{"filename":"/resources/shaders/negative.fs","crunched":0,"start":67576243,"end":67581137,"audio":false},{"filename":"/resources/shaders/negative_shine.fs","crunched":0,"start":67581137,"end":67586047,"audio":false},{"filename":"/resources/shaders/played.fs","crunched":0,"start":67586047,"end":67590837,"audio":false},{"filename":"/resources/shaders/polychrome.fs","crunched":0,"start":67590837,"end":67596663,"audio":false},{"filename":"/resources/shaders/skew.fs","crunched":0,"start":67596663,"end":67597334,"audio":false},{"filename":"/resources/shaders/splash.fs","crunched":0,"start":67597334,"end":67599941,"audio":false},{"filename":"/resources/shaders/vortex.fs","crunched":0,"start":67599941,"end":67600752,"audio":false},{"filename":"/resources/shaders/voucher.fs","crunched":0,"start":67600752,"end":67605581,"audio":false},{"filename":"/resources/sounds/ambientFire1.ogg","crunched":0,"start":67605581,"end":68083912,"audio":true},{"filename":"/resources/sounds/ambientFire2.ogg","crunched":0,"start":68083912,"end":68592409,"audio":true},{"filename":"/resources/sounds/ambientFire3.ogg","crunched":0,"start":68592409,"end":69095966,"audio":true},{"filename":"/resources/sounds/ambientOrgan1.ogg","crunched":0,"start":69095966,"end":69476919,"audio":true},{"filename":"/resources/sounds/button.ogg","crunched":0,"start":69476919,"end":69485052,"audio":true},{"filename":"/resources/sounds/cancel.ogg","crunched":0,"start":69485052,"end":69495132,"audio":true},{"filename":"/resources/sounds/card1.ogg","crunched":0,"start":69495132,"end":69509070,"audio":true},{"filename":"/resources/sounds/card3.ogg","crunched":0,"start":69509070,"end":69520942,"audio":true},{"filename":"/resources/sounds/cardFan2.ogg","crunched":0,"start":69520942,"end":69537411,"audio":true},{"filename":"/resources/sounds/cardSlide1.ogg","crunched":0,"start":69537411,"end":69548339,"audio":true},{"filename":"/resources/sounds/cardSlide2.ogg","crunched":0,"start":69548339,"end":69558222,"audio":true},{"filename":"/resources/sounds/chips1.ogg","crunched":0,"start":69558222,"end":69567206,"audio":true},{"filename":"/resources/sounds/chips2.ogg","crunched":0,"start":69567206,"end":69579323,"audio":true},{"filename":"/resources/sounds/coin1.ogg","crunched":0,"start":69579323,"end":69590632,"audio":true},{"filename":"/resources/sounds/coin2.ogg","crunched":0,"start":69590632,"end":69600358,"audio":true},{"filename":"/resources/sounds/coin3.ogg","crunched":0,"start":69600358,"end":69612021,"audio":true},{"filename":"/resources/sounds/coin4.ogg","crunched":0,"start":69612021,"end":69622546,"audio":true},{"filename":"/resources/sounds/coin5.ogg","crunched":0,"start":69622546,"end":69635648,"audio":true},{"filename":"/resources/sounds/coin6.ogg","crunched":0,"start":69635648,"end":69653699,"audio":true},{"filename":"/resources/sounds/coin7.ogg","crunched":0,"start":69653699,"end":69665014,"audio":true},{"filename":"/resources/sounds/crumple1.ogg","crunched":0,"start":69665014,"end":69679198,"audio":true},{"filename":"/resources/sounds/crumple2.ogg","crunched":0,"start":69679198,"end":69693534,"audio":true},{"filename":"/resources/sounds/crumple3.ogg","crunched":0,"start":69693534,"end":69706818,"audio":true},{"filename":"/resources/sounds/crumple4.ogg","crunched":0,"start":69706818,"end":69719950,"audio":true},{"filename":"/resources/sounds/crumple5.ogg","crunched":0,"start":69719950,"end":69733756,"audio":true},{"filename":"/resources/sounds/crumpleLong1.ogg","crunched":0,"start":69733756,"end":69784894,"audio":true},{"filename":"/resources/sounds/crumpleLong2.ogg","crunched":0,"start":69784894,"end":69839636,"audio":true},{"filename":"/resources/sounds/explosion1.ogg","crunched":0,"start":69839636,"end":69888062,"audio":true},{"filename":"/resources/sounds/explosion_buildup1.ogg","crunched":0,"start":69888062,"end":69919913,"audio":true},{"filename":"/resources/sounds/explosion_release1.ogg","crunched":0,"start":69919913,"end":69951911,"audio":true},{"filename":"/resources/sounds/foil1.ogg","crunched":0,"start":69951911,"end":69960677,"audio":true},{"filename":"/resources/sounds/foil2.ogg","crunched":0,"start":69960677,"end":69970219,"audio":true},{"filename":"/resources/sounds/generic1.ogg","crunched":0,"start":69970219,"end":69977354,"audio":true},{"filename":"/resources/sounds/glass1.ogg","crunched":0,"start":69977354,"end":69994308,"audio":true},{"filename":"/resources/sounds/glass2.ogg","crunched":0,"start":69994308,"end":70011105,"audio":true},{"filename":"/resources/sounds/glass3.ogg","crunched":0,"start":70011105,"end":70027677,"audio":true},{"filename":"/resources/sounds/glass4.ogg","crunched":0,"start":70027677,"end":70045181,"audio":true},{"filename":"/resources/sounds/glass5.ogg","crunched":0,"start":70045181,"end":70062316,"audio":true},{"filename":"/resources/sounds/glass6.ogg","crunched":0,"start":70062316,"end":70080361,"audio":true},{"filename":"/resources/sounds/gold_seal.ogg","crunched":0,"start":70080361,"end":70093645,"audio":true},{"filename":"/resources/sounds/gong.ogg","crunched":0,"start":70093645,"end":70111790,"audio":true},{"filename":"/resources/sounds/highlight1.ogg","crunched":0,"start":70111790,"end":70118977,"audio":true},{"filename":"/resources/sounds/highlight2.ogg","crunched":0,"start":70118977,"end":70132361,"audio":true},{"filename":"/resources/sounds/holo1.ogg","crunched":0,"start":70132361,"end":70144916,"audio":true},{"filename":"/resources/sounds/introPad1.ogg","crunched":0,"start":70144916,"end":70478934,"audio":true},{"filename":"/resources/sounds/magic_crumple.ogg","crunched":0,"start":70478934,"end":70565063,"audio":true},{"filename":"/resources/sounds/magic_crumple2.ogg","crunched":0,"start":70565063,"end":70600393,"audio":true},{"filename":"/resources/sounds/magic_crumple3.ogg","crunched":0,"start":70600393,"end":70624823,"audio":true},{"filename":"/resources/sounds/multhit1.ogg","crunched":0,"start":70624823,"end":70636905,"audio":true},{"filename":"/resources/sounds/multhit2.ogg","crunched":0,"start":70636905,"end":70651857,"audio":true},{"filename":"/resources/sounds/music1.ogg","crunched":0,"start":70651857,"end":73590599,"audio":true},{"filename":"/resources/sounds/music2.ogg","crunched":0,"start":73590599,"end":76205868,"audio":true},{"filename":"/resources/sounds/music3.ogg","crunched":0,"start":76205868,"end":78716926,"audio":true},{"filename":"/resources/sounds/music4.ogg","crunched":0,"start":78716926,"end":81525323,"audio":true},{"filename":"/resources/sounds/music5.ogg","crunched":0,"start":81525323,"end":84371151,"audio":true},{"filename":"/resources/sounds/negative.ogg","crunched":0,"start":84371151,"end":84384349,"audio":true},{"filename":"/resources/sounds/other1.ogg","crunched":0,"start":84384349,"end":84396497,"audio":true},{"filename":"/resources/sounds/paper1.ogg","crunched":0,"start":84396497,"end":84401769,"audio":true},{"filename":"/resources/sounds/polychrome1.ogg","crunched":0,"start":84401769,"end":84431790,"audio":true},{"filename":"/resources/sounds/slice1.ogg","crunched":0,"start":84431790,"end":84440287,"audio":true},{"filename":"/resources/sounds/splash_buildup.ogg","crunched":0,"start":84440287,"end":84779846,"audio":true},{"filename":"/resources/sounds/tarot1.ogg","crunched":0,"start":84779846,"end":84788967,"audio":true},{"filename":"/resources/sounds/tarot2.ogg","crunched":0,"start":84788967,"end":84799789,"audio":true},{"filename":"/resources/sounds/timpani.ogg","crunched":0,"start":84799789,"end":84813980,"audio":true},{"filename":"/resources/sounds/voice1.ogg","crunched":0,"start":84813980,"end":84821064,"audio":true},{"filename":"/resources/sounds/voice10.ogg","crunched":0,"start":84821064,"end":84828155,"audio":true},{"filename":"/resources/sounds/voice11.ogg","crunched":0,"start":84828155,"end":84835144,"audio":true},{"filename":"/resources/sounds/voice2.ogg","crunched":0,"start":84835144,"end":84842164,"audio":true},{"filename":"/resources/sounds/voice3.ogg","crunched":0,"start":84842164,"end":84849263,"audio":true},{"filename":"/resources/sounds/voice4.ogg","crunched":0,"start":84849263,"end":84856626,"audio":true},{"filename":"/resources/sounds/voice5.ogg","crunched":0,"start":84856626,"end":84863821,"audio":true},{"filename":"/resources/sounds/voice6.ogg","crunched":0,"start":84863821,"end":84870940,"audio":true},{"filename":"/resources/sounds/voice7.ogg","crunched":0,"start":84870940,"end":84878001,"audio":true},{"filename":"/resources/sounds/voice8.ogg","crunched":0,"start":84878001,"end":84885165,"audio":true},{"filename":"/resources/sounds/voice9.ogg","crunched":0,"start":84885165,"end":84892331,"audio":true},{"filename":"/resources/sounds/whoosh.ogg","crunched":0,"start":84892331,"end":84902243,"audio":true},{"filename":"/resources/sounds/whoosh1.ogg","crunched":0,"start":84902243,"end":84915145,"audio":true},{"filename":"/resources/sounds/whoosh2.ogg","crunched":0,"start":84915145,"end":84927993,"audio":true},{"filename":"/resources/sounds/whoosh_long.ogg","crunched":0,"start":84927993,"end":85042174,"audio":true},{"filename":"/resources/sounds/win.ogg","crunched":0,"start":85042174,"end":85078740,"audio":true},{"filename":"/resources/textures/1x/8BitDeck.png","crunched":0,"start":85078740,"end":85139879,"audio":false},{"filename":"/resources/textures/1x/8BitDeck_opt2.png","crunched":0,"start":85139879,"end":85212414,"audio":false},{"filename":"/resources/textures/1x/BlindChips.png","crunched":0,"start":85212414,"end":85392289,"audio":false},{"filename":"/resources/textures/1x/Enhancers.png","crunched":0,"start":85392289,"end":85471640,"audio":false},{"filename":"/resources/textures/1x/Jokers.png","crunched":0,"start":85471640,"end":86136891,"audio":false},{"filename":"/resources/textures/1x/ShopSignAnimation.png","crunched":0,"start":86136891,"end":86151047,"audio":false},{"filename":"/resources/textures/1x/Tarots.png","crunched":0,"start":86151047,"end":86282719,"audio":false},{"filename":"/resources/textures/1x/Vouchers.png","crunched":0,"start":86282719,"end":86376463,"audio":false},{"filename":"/resources/textures/1x/balatro.png","crunched":0,"start":86376463,"end":86420001,"audio":false},{"filename":"/resources/textures/1x/balatro_alt.png","crunched":0,"start":86420001,"end":86454821,"audio":false},{"filename":"/resources/textures/1x/boosters.png","crunched":0,"start":86454821,"end":86654618,"audio":false},{"filename":"/resources/textures/1x/chips.png","crunched":0,"start":86654618,"end":86661857,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AC_1.png","crunched":0,"start":86661857,"end":86670685,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AC_2.png","crunched":0,"start":86670685,"end":86679511,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AU_1.png","crunched":0,"start":86679511,"end":86686870,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AU_2.png","crunched":0,"start":86686870,"end":86696008,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_BUG_1.png","crunched":0,"start":86696008,"end":86706340,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_BUG_2.png","crunched":0,"start":86706340,"end":86717905,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_C7_1.png","crunched":0,"start":86717905,"end":86727207,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_C7_2.png","crunched":0,"start":86727207,"end":86736485,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CL_1.png","crunched":0,"start":86736485,"end":86745805,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CL_2.png","crunched":0,"start":86745805,"end":86754593,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CR_1.png","crunched":0,"start":86754593,"end":86763327,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CR_2.png","crunched":0,"start":86763327,"end":86772736,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CYP_1.png","crunched":0,"start":86772736,"end":86781495,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CYP_2.png","crunched":0,"start":86781495,"end":86790272,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_D2_1.png","crunched":0,"start":86790272,"end":86799001,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_D2_2.png","crunched":0,"start":86799001,"end":86807785,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DBD_1.png","crunched":0,"start":86807785,"end":86816911,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DBD_2.png","crunched":0,"start":86816911,"end":86826283,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DS_1.png","crunched":0,"start":86826283,"end":86834178,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DS_2.png","crunched":0,"start":86834178,"end":86842098,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DTD_1.png","crunched":0,"start":86842098,"end":86850128,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DTD_2.png","crunched":0,"start":86850128,"end":86858260,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_EG_1.png","crunched":0,"start":86858260,"end":86864103,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_EG_2.png","crunched":0,"start":86864103,"end":86870193,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_FO_1.png","crunched":0,"start":86870193,"end":86879519,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_FO_2.png","crunched":0,"start":86879519,"end":86889160,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_PC_1.png","crunched":0,"start":86889160,"end":86897312,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_PC_2.png","crunched":0,"start":86897312,"end":86905784,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_R_1.png","crunched":0,"start":86905784,"end":86917151,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_R_2.png","crunched":0,"start":86917151,"end":86929137,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SK_1.png","crunched":0,"start":86929137,"end":86939602,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SK_2.png","crunched":0,"start":86939602,"end":86949949,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STP_1.png","crunched":0,"start":86949949,"end":86958554,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STP_2.png","crunched":0,"start":86958554,"end":86967163,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STS_1.png","crunched":0,"start":86967163,"end":86976622,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STS_2.png","crunched":0,"start":86976622,"end":86986793,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SV_1.png","crunched":0,"start":86986793,"end":86996407,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SV_2.png","crunched":0,"start":86996407,"end":87006654,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TBoI_1.png","crunched":0,"start":87006654,"end":87014732,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TBoI_2.png","crunched":0,"start":87014732,"end":87022471,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TW_1.png","crunched":0,"start":87022471,"end":87031680,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TW_2.png","crunched":0,"start":87031680,"end":87040765,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_VS_1.png","crunched":0,"start":87040765,"end":87048227,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_VS_2.png","crunched":0,"start":87048227,"end":87057379,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_WF_1.png","crunched":0,"start":87057379,"end":87065987,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_WF_2.png","crunched":0,"start":87065987,"end":87076135,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_XR_1.png","crunched":0,"start":87076135,"end":87085944,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_XR_2.png","crunched":0,"start":87085944,"end":87095684,"audio":false},{"filename":"/resources/textures/1x/gamepad_ui.png","crunched":0,"start":87095684,"end":87136801,"audio":false},{"filename":"/resources/textures/1x/icons.png","crunched":0,"start":87136801,"end":87150313,"audio":false},{"filename":"/resources/textures/1x/localthunk-logo.png","crunched":0,"start":87150313,"end":87308133,"audio":false},{"filename":"/resources/textures/1x/playstack-logo.png","crunched":0,"start":87308133,"end":87481920,"audio":false},{"filename":"/resources/textures/1x/stickers.png","crunched":0,"start":87481920,"end":87491395,"audio":false},{"filename":"/resources/textures/1x/tags.png","crunched":0,"start":87491395,"end":87502188,"audio":false},{"filename":"/resources/textures/1x/ui_assets.png","crunched":0,"start":87502188,"end":87503783,"audio":false},{"filename":"/resources/textures/1x/ui_assets_opt2.png","crunched":0,"start":87503783,"end":87505363,"audio":false},{"filename":"/resources/textures/2x/8BitDeck.png","crunched":0,"start":87505363,"end":87665501,"audio":false},{"filename":"/resources/textures/2x/8BitDeck_opt2.png","crunched":0,"start":87665501,"end":87835162,"audio":false},{"filename":"/resources/textures/2x/BlindChips.png","crunched":0,"start":87835162,"end":88338328,"audio":false},{"filename":"/resources/textures/2x/Enhancers.png","crunched":0,"start":88338328,"end":88485370,"audio":false},{"filename":"/resources/textures/2x/Jokers.png","crunched":0,"start":88485370,"end":89876484,"audio":false},{"filename":"/resources/textures/2x/ShopSignAnimation.png","crunched":0,"start":89876484,"end":89912303,"audio":false},{"filename":"/resources/textures/2x/Tarots.png","crunched":0,"start":89912303,"end":90197610,"audio":false},{"filename":"/resources/textures/2x/Vouchers.png","crunched":0,"start":90197610,"end":90413614,"audio":false},{"filename":"/resources/textures/2x/balatro.png","crunched":0,"start":90413614,"end":90491429,"audio":false},{"filename":"/resources/textures/2x/balatro_alt.png","crunched":0,"start":90491429,"end":90558335,"audio":false},{"filename":"/resources/textures/2x/boosters.png","crunched":0,"start":90558335,"end":90893534,"audio":false},{"filename":"/resources/textures/2x/chips.png","crunched":0,"start":90893534,"end":90907200,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AC_1.png","crunched":0,"start":90907200,"end":90924515,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AC_2.png","crunched":0,"start":90924515,"end":90941867,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AU_1.png","crunched":0,"start":90941867,"end":90957559,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AU_2.png","crunched":0,"start":90957559,"end":90974716,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_BUG_1.png","crunched":0,"start":90974716,"end":90993690,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_BUG_2.png","crunched":0,"start":90993690,"end":91013851,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_C7_1.png","crunched":0,"start":91013851,"end":91031300,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_C7_2.png","crunched":0,"start":91031300,"end":91049038,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CL_1.png","crunched":0,"start":91049038,"end":91066958,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CL_2.png","crunched":0,"start":91066958,"end":91083989,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CR_1.png","crunched":0,"start":91083989,"end":91100846,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CR_2.png","crunched":0,"start":91100846,"end":91118297,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CYP_1.png","crunched":0,"start":91118297,"end":91136203,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CYP_2.png","crunched":0,"start":91136203,"end":91154052,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_D2_1.png","crunched":0,"start":91154052,"end":91170956,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_D2_2.png","crunched":0,"start":91170956,"end":91187914,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DBD_1.png","crunched":0,"start":91187914,"end":91205515,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DBD_2.png","crunched":0,"start":91205515,"end":91223321,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DS_1.png","crunched":0,"start":91223321,"end":91239936,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DS_2.png","crunched":0,"start":91239936,"end":91256578,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DTD_1.png","crunched":0,"start":91256578,"end":91272193,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DTD_2.png","crunched":0,"start":91272193,"end":91287965,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_EG_1.png","crunched":0,"start":91287965,"end":91301456,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_EG_2.png","crunched":0,"start":91301456,"end":91315294,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_FO_1.png","crunched":0,"start":91315294,"end":91333193,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_FO_2.png","crunched":0,"start":91333193,"end":91351531,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_PC_1.png","crunched":0,"start":91351531,"end":91368551,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_PC_2.png","crunched":0,"start":91368551,"end":91385594,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_R_1.png","crunched":0,"start":91385594,"end":91406202,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_R_2.png","crunched":0,"start":91406202,"end":91428014,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SK_1.png","crunched":0,"start":91428014,"end":91447628,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SK_2.png","crunched":0,"start":91447628,"end":91466298,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STP_1.png","crunched":0,"start":91466298,"end":91483257,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STP_2.png","crunched":0,"start":91483257,"end":91500254,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STS_1.png","crunched":0,"start":91500254,"end":91518308,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STS_2.png","crunched":0,"start":91518308,"end":91537596,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SV_1.png","crunched":0,"start":91537596,"end":91555228,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SV_2.png","crunched":0,"start":91555228,"end":91573500,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TBoI_1.png","crunched":0,"start":91573500,"end":91589906,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TBoI_2.png","crunched":0,"start":91589906,"end":91606290,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TW_1.png","crunched":0,"start":91606290,"end":91623502,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TW_2.png","crunched":0,"start":91623502,"end":91640694,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_VS_1.png","crunched":0,"start":91640694,"end":91656233,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_VS_2.png","crunched":0,"start":91656233,"end":91673455,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_WF_1.png","crunched":0,"start":91673455,"end":91690990,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_WF_2.png","crunched":0,"start":91690990,"end":91709933,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_XR_1.png","crunched":0,"start":91709933,"end":91728571,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_XR_2.png","crunched":0,"start":91728571,"end":91746289,"audio":false},{"filename":"/resources/textures/2x/gamepad_ui.png","crunched":0,"start":91746289,"end":91864108,"audio":false},{"filename":"/resources/textures/2x/icons.png","crunched":0,"start":91864108,"end":91896381,"audio":false},{"filename":"/resources/textures/2x/localthunk-logo.png","crunched":0,"start":91896381,"end":92397131,"audio":false},{"filename":"/resources/textures/2x/playstack-logo.png","crunched":0,"start":92397131,"end":92855715,"audio":false},{"filename":"/resources/textures/2x/stickers.png","crunched":0,"start":92855715,"end":92883673,"audio":false},{"filename":"/resources/textures/2x/tags.png","crunched":0,"start":92883673,"end":92904146,"audio":false},{"filename":"/resources/textures/2x/ui_assets.png","crunched":0,"start":92904146,"end":92907581,"audio":false},{"filename":"/resources/textures/2x/ui_assets_opt2.png","crunched":0,"start":92907581,"end":92911016,"audio":false},{"filename":"/resources/textures/README.txt","crunched":0,"start":92911016,"end":92911445,"audio":false},{"filename":"/tag.lua","crunched":0,"start":92911445,"end":92936584,"audio":false},{"filename":"/version.jkr","crunched":0,"start":92936584,"end":92936619,"audio":false}]});
})();
