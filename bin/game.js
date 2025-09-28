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
  loadPackage({"package_uuid":"39b277bf-2011-41c7-9d2f-a80f0907e1f5","remote_package_size":92936652,"files":[{"filename":"/back.lua","crunched":0,"start":0,"end":12555,"audio":false},{"filename":"/blind.lua","crunched":0,"start":12555,"end":40089,"audio":false},{"filename":"/card.lua","crunched":0,"start":40089,"end":282640,"audio":false},{"filename":"/card_character.lua","crunched":0,"start":282640,"end":287998,"audio":false},{"filename":"/cardarea.lua","crunched":0,"start":287998,"end":320080,"audio":false},{"filename":"/challenges.lua","crunched":0,"start":320080,"end":344012,"audio":false},{"filename":"/conf.lua","crunched":0,"start":344012,"end":344222,"audio":false},{"filename":"/engine/animatedsprite.lua","crunched":0,"start":344222,"end":347494,"audio":false},{"filename":"/engine/controller.lua","crunched":0,"start":347494,"end":408148,"audio":false},{"filename":"/engine/event.lua","crunched":0,"start":408148,"end":415182,"audio":false},{"filename":"/engine/http_manager.lua","crunched":0,"start":415182,"end":415852,"audio":false},{"filename":"/engine/moveable.lua","crunched":0,"start":415852,"end":436383,"audio":false},{"filename":"/engine/node.lua","crunched":0,"start":436383,"end":452100,"audio":false},{"filename":"/engine/object.lua","crunched":0,"start":452100,"end":452766,"audio":false},{"filename":"/engine/particles.lua","crunched":0,"start":452766,"end":459361,"audio":false},{"filename":"/engine/profile.lua","crunched":0,"start":459361,"end":463934,"audio":false},{"filename":"/engine/save_manager.lua","crunched":0,"start":463934,"end":467728,"audio":false},{"filename":"/engine/sound_manager.lua","crunched":0,"start":467728,"end":474656,"audio":false},{"filename":"/engine/sprite.lua","crunched":0,"start":474656,"end":482622,"audio":false},{"filename":"/engine/string_packer.lua","crunched":0,"start":482622,"end":485402,"audio":false},{"filename":"/engine/text.lua","crunched":0,"start":485402,"end":500358,"audio":false},{"filename":"/engine/ui.lua","crunched":0,"start":500358,"end":545655,"audio":false},{"filename":"/functions/UI_definitions.lua","crunched":0,"start":545655,"end":897898,"audio":false},{"filename":"/functions/button_callbacks.lua","crunched":0,"start":897898,"end":1015393,"audio":false},{"filename":"/functions/common_events.lua","crunched":0,"start":1015393,"end":1146547,"audio":false},{"filename":"/functions/misc_functions.lua","crunched":0,"start":1146547,"end":1220114,"audio":false},{"filename":"/functions/state_events.lua","crunched":0,"start":1220114,"end":1296076,"audio":false},{"filename":"/functions/test_functions.lua","crunched":0,"start":1296076,"end":1304225,"audio":false},{"filename":"/game.lua","crunched":0,"start":1304225,"end":1541597,"audio":false},{"filename":"/globals.lua","crunched":0,"start":1541597,"end":1558295,"audio":false},{"filename":"/localization/de.lua","crunched":0,"start":1558295,"end":1712976,"audio":false},{"filename":"/localization/en-us.lua","crunched":0,"start":1712976,"end":1859739,"audio":false},{"filename":"/localization/es_419.lua","crunched":0,"start":1859739,"end":2013301,"audio":false},{"filename":"/localization/es_ES.lua","crunched":0,"start":2013301,"end":2166971,"audio":false},{"filename":"/localization/fr.lua","crunched":0,"start":2166971,"end":2324521,"audio":false},{"filename":"/localization/id.lua","crunched":0,"start":2324521,"end":2476178,"audio":false},{"filename":"/localization/it.lua","crunched":0,"start":2476178,"end":2628044,"audio":false},{"filename":"/localization/ja.lua","crunched":0,"start":2628044,"end":2796441,"audio":false},{"filename":"/localization/ko.lua","crunched":0,"start":2796441,"end":2956514,"audio":false},{"filename":"/localization/nl.lua","crunched":0,"start":2956514,"end":3109285,"audio":false},{"filename":"/localization/pl.lua","crunched":0,"start":3109285,"end":3264171,"audio":false},{"filename":"/localization/pt_BR.lua","crunched":0,"start":3264171,"end":3417553,"audio":false},{"filename":"/localization/ru.lua","crunched":0,"start":3417553,"end":3599424,"audio":false},{"filename":"/localization/zh_CN.lua","crunched":0,"start":3599424,"end":3746831,"audio":false},{"filename":"/localization/zh_TW.lua","crunched":0,"start":3746831,"end":3893873,"audio":false},{"filename":"/main.lua","crunched":0,"start":3893873,"end":3905886,"audio":false},{"filename":"/resources/fonts/GoNotoCJKCore.ttf","crunched":0,"start":3905886,"end":22405858,"audio":false},{"filename":"/resources/fonts/GoNotoCurrent-Bold.ttf","crunched":0,"start":22405858,"end":36939902,"audio":false},{"filename":"/resources/fonts/NotoSans-Bold.ttf","crunched":0,"start":36939902,"end":37522506,"audio":false},{"filename":"/resources/fonts/NotoSansJP-Bold.ttf","crunched":0,"start":37522506,"end":43250334,"audio":false},{"filename":"/resources/fonts/NotoSansKR-Bold.ttf","crunched":0,"start":43250334,"end":49441158,"audio":false},{"filename":"/resources/fonts/NotoSansSC-Bold.ttf","crunched":0,"start":49441158,"end":59991274,"audio":false},{"filename":"/resources/fonts/NotoSansTC-Bold.ttf","crunched":0,"start":59991274,"end":67096586,"audio":false},{"filename":"/resources/fonts/m6x11plus.ttf","crunched":0,"start":67096586,"end":67131651,"audio":false},{"filename":"/resources/gamecontrollerdb.txt","crunched":0,"start":67131651,"end":67529475,"audio":false},{"filename":"/resources/shaders/CRT.fs","crunched":0,"start":67529475,"end":67536745,"audio":false},{"filename":"/resources/shaders/background.fs","crunched":0,"start":67536745,"end":67539265,"audio":false},{"filename":"/resources/shaders/booster.fs","crunched":0,"start":67539265,"end":67544588,"audio":false},{"filename":"/resources/shaders/debuff.fs","crunched":0,"start":67544588,"end":67549752,"audio":false},{"filename":"/resources/shaders/dissolve.fs","crunched":0,"start":67549752,"end":67554021,"audio":false},{"filename":"/resources/shaders/flame.fs","crunched":0,"start":67554021,"end":67556870,"audio":false},{"filename":"/resources/shaders/flash.fs","crunched":0,"start":67556870,"end":67557771,"audio":false},{"filename":"/resources/shaders/foil.fs","crunched":0,"start":67557771,"end":67563706,"audio":false},{"filename":"/resources/shaders/gold_seal.fs","crunched":0,"start":67563706,"end":67564507,"audio":false},{"filename":"/resources/shaders/holo.fs","crunched":0,"start":67564507,"end":67570514,"audio":false},{"filename":"/resources/shaders/hologram.fs","crunched":0,"start":67570514,"end":67576276,"audio":false},{"filename":"/resources/shaders/negative.fs","crunched":0,"start":67576276,"end":67581170,"audio":false},{"filename":"/resources/shaders/negative_shine.fs","crunched":0,"start":67581170,"end":67586080,"audio":false},{"filename":"/resources/shaders/played.fs","crunched":0,"start":67586080,"end":67590870,"audio":false},{"filename":"/resources/shaders/polychrome.fs","crunched":0,"start":67590870,"end":67596696,"audio":false},{"filename":"/resources/shaders/skew.fs","crunched":0,"start":67596696,"end":67597367,"audio":false},{"filename":"/resources/shaders/splash.fs","crunched":0,"start":67597367,"end":67599974,"audio":false},{"filename":"/resources/shaders/vortex.fs","crunched":0,"start":67599974,"end":67600785,"audio":false},{"filename":"/resources/shaders/voucher.fs","crunched":0,"start":67600785,"end":67605614,"audio":false},{"filename":"/resources/sounds/ambientFire1.ogg","crunched":0,"start":67605614,"end":68083945,"audio":true},{"filename":"/resources/sounds/ambientFire2.ogg","crunched":0,"start":68083945,"end":68592442,"audio":true},{"filename":"/resources/sounds/ambientFire3.ogg","crunched":0,"start":68592442,"end":69095999,"audio":true},{"filename":"/resources/sounds/ambientOrgan1.ogg","crunched":0,"start":69095999,"end":69476952,"audio":true},{"filename":"/resources/sounds/button.ogg","crunched":0,"start":69476952,"end":69485085,"audio":true},{"filename":"/resources/sounds/cancel.ogg","crunched":0,"start":69485085,"end":69495165,"audio":true},{"filename":"/resources/sounds/card1.ogg","crunched":0,"start":69495165,"end":69509103,"audio":true},{"filename":"/resources/sounds/card3.ogg","crunched":0,"start":69509103,"end":69520975,"audio":true},{"filename":"/resources/sounds/cardFan2.ogg","crunched":0,"start":69520975,"end":69537444,"audio":true},{"filename":"/resources/sounds/cardSlide1.ogg","crunched":0,"start":69537444,"end":69548372,"audio":true},{"filename":"/resources/sounds/cardSlide2.ogg","crunched":0,"start":69548372,"end":69558255,"audio":true},{"filename":"/resources/sounds/chips1.ogg","crunched":0,"start":69558255,"end":69567239,"audio":true},{"filename":"/resources/sounds/chips2.ogg","crunched":0,"start":69567239,"end":69579356,"audio":true},{"filename":"/resources/sounds/coin1.ogg","crunched":0,"start":69579356,"end":69590665,"audio":true},{"filename":"/resources/sounds/coin2.ogg","crunched":0,"start":69590665,"end":69600391,"audio":true},{"filename":"/resources/sounds/coin3.ogg","crunched":0,"start":69600391,"end":69612054,"audio":true},{"filename":"/resources/sounds/coin4.ogg","crunched":0,"start":69612054,"end":69622579,"audio":true},{"filename":"/resources/sounds/coin5.ogg","crunched":0,"start":69622579,"end":69635681,"audio":true},{"filename":"/resources/sounds/coin6.ogg","crunched":0,"start":69635681,"end":69653732,"audio":true},{"filename":"/resources/sounds/coin7.ogg","crunched":0,"start":69653732,"end":69665047,"audio":true},{"filename":"/resources/sounds/crumple1.ogg","crunched":0,"start":69665047,"end":69679231,"audio":true},{"filename":"/resources/sounds/crumple2.ogg","crunched":0,"start":69679231,"end":69693567,"audio":true},{"filename":"/resources/sounds/crumple3.ogg","crunched":0,"start":69693567,"end":69706851,"audio":true},{"filename":"/resources/sounds/crumple4.ogg","crunched":0,"start":69706851,"end":69719983,"audio":true},{"filename":"/resources/sounds/crumple5.ogg","crunched":0,"start":69719983,"end":69733789,"audio":true},{"filename":"/resources/sounds/crumpleLong1.ogg","crunched":0,"start":69733789,"end":69784927,"audio":true},{"filename":"/resources/sounds/crumpleLong2.ogg","crunched":0,"start":69784927,"end":69839669,"audio":true},{"filename":"/resources/sounds/explosion1.ogg","crunched":0,"start":69839669,"end":69888095,"audio":true},{"filename":"/resources/sounds/explosion_buildup1.ogg","crunched":0,"start":69888095,"end":69919946,"audio":true},{"filename":"/resources/sounds/explosion_release1.ogg","crunched":0,"start":69919946,"end":69951944,"audio":true},{"filename":"/resources/sounds/foil1.ogg","crunched":0,"start":69951944,"end":69960710,"audio":true},{"filename":"/resources/sounds/foil2.ogg","crunched":0,"start":69960710,"end":69970252,"audio":true},{"filename":"/resources/sounds/generic1.ogg","crunched":0,"start":69970252,"end":69977387,"audio":true},{"filename":"/resources/sounds/glass1.ogg","crunched":0,"start":69977387,"end":69994341,"audio":true},{"filename":"/resources/sounds/glass2.ogg","crunched":0,"start":69994341,"end":70011138,"audio":true},{"filename":"/resources/sounds/glass3.ogg","crunched":0,"start":70011138,"end":70027710,"audio":true},{"filename":"/resources/sounds/glass4.ogg","crunched":0,"start":70027710,"end":70045214,"audio":true},{"filename":"/resources/sounds/glass5.ogg","crunched":0,"start":70045214,"end":70062349,"audio":true},{"filename":"/resources/sounds/glass6.ogg","crunched":0,"start":70062349,"end":70080394,"audio":true},{"filename":"/resources/sounds/gold_seal.ogg","crunched":0,"start":70080394,"end":70093678,"audio":true},{"filename":"/resources/sounds/gong.ogg","crunched":0,"start":70093678,"end":70111823,"audio":true},{"filename":"/resources/sounds/highlight1.ogg","crunched":0,"start":70111823,"end":70119010,"audio":true},{"filename":"/resources/sounds/highlight2.ogg","crunched":0,"start":70119010,"end":70132394,"audio":true},{"filename":"/resources/sounds/holo1.ogg","crunched":0,"start":70132394,"end":70144949,"audio":true},{"filename":"/resources/sounds/introPad1.ogg","crunched":0,"start":70144949,"end":70478967,"audio":true},{"filename":"/resources/sounds/magic_crumple.ogg","crunched":0,"start":70478967,"end":70565096,"audio":true},{"filename":"/resources/sounds/magic_crumple2.ogg","crunched":0,"start":70565096,"end":70600426,"audio":true},{"filename":"/resources/sounds/magic_crumple3.ogg","crunched":0,"start":70600426,"end":70624856,"audio":true},{"filename":"/resources/sounds/multhit1.ogg","crunched":0,"start":70624856,"end":70636938,"audio":true},{"filename":"/resources/sounds/multhit2.ogg","crunched":0,"start":70636938,"end":70651890,"audio":true},{"filename":"/resources/sounds/music1.ogg","crunched":0,"start":70651890,"end":73590632,"audio":true},{"filename":"/resources/sounds/music2.ogg","crunched":0,"start":73590632,"end":76205901,"audio":true},{"filename":"/resources/sounds/music3.ogg","crunched":0,"start":76205901,"end":78716959,"audio":true},{"filename":"/resources/sounds/music4.ogg","crunched":0,"start":78716959,"end":81525356,"audio":true},{"filename":"/resources/sounds/music5.ogg","crunched":0,"start":81525356,"end":84371184,"audio":true},{"filename":"/resources/sounds/negative.ogg","crunched":0,"start":84371184,"end":84384382,"audio":true},{"filename":"/resources/sounds/other1.ogg","crunched":0,"start":84384382,"end":84396530,"audio":true},{"filename":"/resources/sounds/paper1.ogg","crunched":0,"start":84396530,"end":84401802,"audio":true},{"filename":"/resources/sounds/polychrome1.ogg","crunched":0,"start":84401802,"end":84431823,"audio":true},{"filename":"/resources/sounds/slice1.ogg","crunched":0,"start":84431823,"end":84440320,"audio":true},{"filename":"/resources/sounds/splash_buildup.ogg","crunched":0,"start":84440320,"end":84779879,"audio":true},{"filename":"/resources/sounds/tarot1.ogg","crunched":0,"start":84779879,"end":84789000,"audio":true},{"filename":"/resources/sounds/tarot2.ogg","crunched":0,"start":84789000,"end":84799822,"audio":true},{"filename":"/resources/sounds/timpani.ogg","crunched":0,"start":84799822,"end":84814013,"audio":true},{"filename":"/resources/sounds/voice1.ogg","crunched":0,"start":84814013,"end":84821097,"audio":true},{"filename":"/resources/sounds/voice10.ogg","crunched":0,"start":84821097,"end":84828188,"audio":true},{"filename":"/resources/sounds/voice11.ogg","crunched":0,"start":84828188,"end":84835177,"audio":true},{"filename":"/resources/sounds/voice2.ogg","crunched":0,"start":84835177,"end":84842197,"audio":true},{"filename":"/resources/sounds/voice3.ogg","crunched":0,"start":84842197,"end":84849296,"audio":true},{"filename":"/resources/sounds/voice4.ogg","crunched":0,"start":84849296,"end":84856659,"audio":true},{"filename":"/resources/sounds/voice5.ogg","crunched":0,"start":84856659,"end":84863854,"audio":true},{"filename":"/resources/sounds/voice6.ogg","crunched":0,"start":84863854,"end":84870973,"audio":true},{"filename":"/resources/sounds/voice7.ogg","crunched":0,"start":84870973,"end":84878034,"audio":true},{"filename":"/resources/sounds/voice8.ogg","crunched":0,"start":84878034,"end":84885198,"audio":true},{"filename":"/resources/sounds/voice9.ogg","crunched":0,"start":84885198,"end":84892364,"audio":true},{"filename":"/resources/sounds/whoosh.ogg","crunched":0,"start":84892364,"end":84902276,"audio":true},{"filename":"/resources/sounds/whoosh1.ogg","crunched":0,"start":84902276,"end":84915178,"audio":true},{"filename":"/resources/sounds/whoosh2.ogg","crunched":0,"start":84915178,"end":84928026,"audio":true},{"filename":"/resources/sounds/whoosh_long.ogg","crunched":0,"start":84928026,"end":85042207,"audio":true},{"filename":"/resources/sounds/win.ogg","crunched":0,"start":85042207,"end":85078773,"audio":true},{"filename":"/resources/textures/1x/8BitDeck.png","crunched":0,"start":85078773,"end":85139912,"audio":false},{"filename":"/resources/textures/1x/8BitDeck_opt2.png","crunched":0,"start":85139912,"end":85212447,"audio":false},{"filename":"/resources/textures/1x/BlindChips.png","crunched":0,"start":85212447,"end":85392322,"audio":false},{"filename":"/resources/textures/1x/Enhancers.png","crunched":0,"start":85392322,"end":85471673,"audio":false},{"filename":"/resources/textures/1x/Jokers.png","crunched":0,"start":85471673,"end":86136924,"audio":false},{"filename":"/resources/textures/1x/ShopSignAnimation.png","crunched":0,"start":86136924,"end":86151080,"audio":false},{"filename":"/resources/textures/1x/Tarots.png","crunched":0,"start":86151080,"end":86282752,"audio":false},{"filename":"/resources/textures/1x/Vouchers.png","crunched":0,"start":86282752,"end":86376496,"audio":false},{"filename":"/resources/textures/1x/balatro.png","crunched":0,"start":86376496,"end":86420034,"audio":false},{"filename":"/resources/textures/1x/balatro_alt.png","crunched":0,"start":86420034,"end":86454854,"audio":false},{"filename":"/resources/textures/1x/boosters.png","crunched":0,"start":86454854,"end":86654651,"audio":false},{"filename":"/resources/textures/1x/chips.png","crunched":0,"start":86654651,"end":86661890,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AC_1.png","crunched":0,"start":86661890,"end":86670718,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AC_2.png","crunched":0,"start":86670718,"end":86679544,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AU_1.png","crunched":0,"start":86679544,"end":86686903,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AU_2.png","crunched":0,"start":86686903,"end":86696041,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_BUG_1.png","crunched":0,"start":86696041,"end":86706373,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_BUG_2.png","crunched":0,"start":86706373,"end":86717938,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_C7_1.png","crunched":0,"start":86717938,"end":86727240,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_C7_2.png","crunched":0,"start":86727240,"end":86736518,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CL_1.png","crunched":0,"start":86736518,"end":86745838,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CL_2.png","crunched":0,"start":86745838,"end":86754626,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CR_1.png","crunched":0,"start":86754626,"end":86763360,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CR_2.png","crunched":0,"start":86763360,"end":86772769,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CYP_1.png","crunched":0,"start":86772769,"end":86781528,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CYP_2.png","crunched":0,"start":86781528,"end":86790305,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_D2_1.png","crunched":0,"start":86790305,"end":86799034,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_D2_2.png","crunched":0,"start":86799034,"end":86807818,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DBD_1.png","crunched":0,"start":86807818,"end":86816944,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DBD_2.png","crunched":0,"start":86816944,"end":86826316,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DS_1.png","crunched":0,"start":86826316,"end":86834211,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DS_2.png","crunched":0,"start":86834211,"end":86842131,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DTD_1.png","crunched":0,"start":86842131,"end":86850161,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DTD_2.png","crunched":0,"start":86850161,"end":86858293,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_EG_1.png","crunched":0,"start":86858293,"end":86864136,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_EG_2.png","crunched":0,"start":86864136,"end":86870226,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_FO_1.png","crunched":0,"start":86870226,"end":86879552,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_FO_2.png","crunched":0,"start":86879552,"end":86889193,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_PC_1.png","crunched":0,"start":86889193,"end":86897345,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_PC_2.png","crunched":0,"start":86897345,"end":86905817,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_R_1.png","crunched":0,"start":86905817,"end":86917184,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_R_2.png","crunched":0,"start":86917184,"end":86929170,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SK_1.png","crunched":0,"start":86929170,"end":86939635,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SK_2.png","crunched":0,"start":86939635,"end":86949982,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STP_1.png","crunched":0,"start":86949982,"end":86958587,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STP_2.png","crunched":0,"start":86958587,"end":86967196,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STS_1.png","crunched":0,"start":86967196,"end":86976655,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STS_2.png","crunched":0,"start":86976655,"end":86986826,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SV_1.png","crunched":0,"start":86986826,"end":86996440,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SV_2.png","crunched":0,"start":86996440,"end":87006687,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TBoI_1.png","crunched":0,"start":87006687,"end":87014765,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TBoI_2.png","crunched":0,"start":87014765,"end":87022504,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TW_1.png","crunched":0,"start":87022504,"end":87031713,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TW_2.png","crunched":0,"start":87031713,"end":87040798,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_VS_1.png","crunched":0,"start":87040798,"end":87048260,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_VS_2.png","crunched":0,"start":87048260,"end":87057412,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_WF_1.png","crunched":0,"start":87057412,"end":87066020,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_WF_2.png","crunched":0,"start":87066020,"end":87076168,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_XR_1.png","crunched":0,"start":87076168,"end":87085977,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_XR_2.png","crunched":0,"start":87085977,"end":87095717,"audio":false},{"filename":"/resources/textures/1x/gamepad_ui.png","crunched":0,"start":87095717,"end":87136834,"audio":false},{"filename":"/resources/textures/1x/icons.png","crunched":0,"start":87136834,"end":87150346,"audio":false},{"filename":"/resources/textures/1x/localthunk-logo.png","crunched":0,"start":87150346,"end":87308166,"audio":false},{"filename":"/resources/textures/1x/playstack-logo.png","crunched":0,"start":87308166,"end":87481953,"audio":false},{"filename":"/resources/textures/1x/stickers.png","crunched":0,"start":87481953,"end":87491428,"audio":false},{"filename":"/resources/textures/1x/tags.png","crunched":0,"start":87491428,"end":87502221,"audio":false},{"filename":"/resources/textures/1x/ui_assets.png","crunched":0,"start":87502221,"end":87503816,"audio":false},{"filename":"/resources/textures/1x/ui_assets_opt2.png","crunched":0,"start":87503816,"end":87505396,"audio":false},{"filename":"/resources/textures/2x/8BitDeck.png","crunched":0,"start":87505396,"end":87665534,"audio":false},{"filename":"/resources/textures/2x/8BitDeck_opt2.png","crunched":0,"start":87665534,"end":87835195,"audio":false},{"filename":"/resources/textures/2x/BlindChips.png","crunched":0,"start":87835195,"end":88338361,"audio":false},{"filename":"/resources/textures/2x/Enhancers.png","crunched":0,"start":88338361,"end":88485403,"audio":false},{"filename":"/resources/textures/2x/Jokers.png","crunched":0,"start":88485403,"end":89876517,"audio":false},{"filename":"/resources/textures/2x/ShopSignAnimation.png","crunched":0,"start":89876517,"end":89912336,"audio":false},{"filename":"/resources/textures/2x/Tarots.png","crunched":0,"start":89912336,"end":90197643,"audio":false},{"filename":"/resources/textures/2x/Vouchers.png","crunched":0,"start":90197643,"end":90413647,"audio":false},{"filename":"/resources/textures/2x/balatro.png","crunched":0,"start":90413647,"end":90491462,"audio":false},{"filename":"/resources/textures/2x/balatro_alt.png","crunched":0,"start":90491462,"end":90558368,"audio":false},{"filename":"/resources/textures/2x/boosters.png","crunched":0,"start":90558368,"end":90893567,"audio":false},{"filename":"/resources/textures/2x/chips.png","crunched":0,"start":90893567,"end":90907233,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AC_1.png","crunched":0,"start":90907233,"end":90924548,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AC_2.png","crunched":0,"start":90924548,"end":90941900,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AU_1.png","crunched":0,"start":90941900,"end":90957592,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AU_2.png","crunched":0,"start":90957592,"end":90974749,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_BUG_1.png","crunched":0,"start":90974749,"end":90993723,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_BUG_2.png","crunched":0,"start":90993723,"end":91013884,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_C7_1.png","crunched":0,"start":91013884,"end":91031333,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_C7_2.png","crunched":0,"start":91031333,"end":91049071,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CL_1.png","crunched":0,"start":91049071,"end":91066991,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CL_2.png","crunched":0,"start":91066991,"end":91084022,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CR_1.png","crunched":0,"start":91084022,"end":91100879,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CR_2.png","crunched":0,"start":91100879,"end":91118330,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CYP_1.png","crunched":0,"start":91118330,"end":91136236,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CYP_2.png","crunched":0,"start":91136236,"end":91154085,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_D2_1.png","crunched":0,"start":91154085,"end":91170989,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_D2_2.png","crunched":0,"start":91170989,"end":91187947,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DBD_1.png","crunched":0,"start":91187947,"end":91205548,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DBD_2.png","crunched":0,"start":91205548,"end":91223354,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DS_1.png","crunched":0,"start":91223354,"end":91239969,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DS_2.png","crunched":0,"start":91239969,"end":91256611,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DTD_1.png","crunched":0,"start":91256611,"end":91272226,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DTD_2.png","crunched":0,"start":91272226,"end":91287998,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_EG_1.png","crunched":0,"start":91287998,"end":91301489,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_EG_2.png","crunched":0,"start":91301489,"end":91315327,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_FO_1.png","crunched":0,"start":91315327,"end":91333226,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_FO_2.png","crunched":0,"start":91333226,"end":91351564,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_PC_1.png","crunched":0,"start":91351564,"end":91368584,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_PC_2.png","crunched":0,"start":91368584,"end":91385627,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_R_1.png","crunched":0,"start":91385627,"end":91406235,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_R_2.png","crunched":0,"start":91406235,"end":91428047,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SK_1.png","crunched":0,"start":91428047,"end":91447661,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SK_2.png","crunched":0,"start":91447661,"end":91466331,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STP_1.png","crunched":0,"start":91466331,"end":91483290,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STP_2.png","crunched":0,"start":91483290,"end":91500287,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STS_1.png","crunched":0,"start":91500287,"end":91518341,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STS_2.png","crunched":0,"start":91518341,"end":91537629,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SV_1.png","crunched":0,"start":91537629,"end":91555261,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SV_2.png","crunched":0,"start":91555261,"end":91573533,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TBoI_1.png","crunched":0,"start":91573533,"end":91589939,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TBoI_2.png","crunched":0,"start":91589939,"end":91606323,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TW_1.png","crunched":0,"start":91606323,"end":91623535,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TW_2.png","crunched":0,"start":91623535,"end":91640727,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_VS_1.png","crunched":0,"start":91640727,"end":91656266,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_VS_2.png","crunched":0,"start":91656266,"end":91673488,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_WF_1.png","crunched":0,"start":91673488,"end":91691023,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_WF_2.png","crunched":0,"start":91691023,"end":91709966,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_XR_1.png","crunched":0,"start":91709966,"end":91728604,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_XR_2.png","crunched":0,"start":91728604,"end":91746322,"audio":false},{"filename":"/resources/textures/2x/gamepad_ui.png","crunched":0,"start":91746322,"end":91864141,"audio":false},{"filename":"/resources/textures/2x/icons.png","crunched":0,"start":91864141,"end":91896414,"audio":false},{"filename":"/resources/textures/2x/localthunk-logo.png","crunched":0,"start":91896414,"end":92397164,"audio":false},{"filename":"/resources/textures/2x/playstack-logo.png","crunched":0,"start":92397164,"end":92855748,"audio":false},{"filename":"/resources/textures/2x/stickers.png","crunched":0,"start":92855748,"end":92883706,"audio":false},{"filename":"/resources/textures/2x/tags.png","crunched":0,"start":92883706,"end":92904179,"audio":false},{"filename":"/resources/textures/2x/ui_assets.png","crunched":0,"start":92904179,"end":92907614,"audio":false},{"filename":"/resources/textures/2x/ui_assets_opt2.png","crunched":0,"start":92907614,"end":92911049,"audio":false},{"filename":"/resources/textures/README.txt","crunched":0,"start":92911049,"end":92911478,"audio":false},{"filename":"/tag.lua","crunched":0,"start":92911478,"end":92936617,"audio":false},{"filename":"/version.jkr","crunched":0,"start":92936617,"end":92936652,"audio":false}]});
})();
