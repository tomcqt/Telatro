var Module;

// DEBUG MODE FLAG
const DEBUG_MODE = true;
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
  loadPackage({"package_uuid":"50f59cd3-9d1d-44d7-91d9-4f9ea98879b6","remote_package_size":92948933,"files":[{"filename":"/back.lua","crunched":0,"start":0,"end":12555,"audio":false},{"filename":"/blind.lua","crunched":0,"start":12555,"end":40089,"audio":false},{"filename":"/card.lua","crunched":0,"start":40089,"end":282640,"audio":false},{"filename":"/cardarea.lua","crunched":0,"start":282640,"end":314722,"audio":false},{"filename":"/card_character.lua","crunched":0,"start":314722,"end":320080,"audio":false},{"filename":"/challenges.lua","crunched":0,"start":320080,"end":344012,"audio":false},{"filename":"/conf.lua","crunched":0,"start":344012,"end":344296,"audio":false},{"filename":"/engine/animatedsprite.lua","crunched":0,"start":344296,"end":347568,"audio":false},{"filename":"/engine/controller.lua","crunched":0,"start":347568,"end":408222,"audio":false},{"filename":"/engine/event.lua","crunched":0,"start":408222,"end":415256,"audio":false},{"filename":"/engine/http_manager.lua","crunched":0,"start":415256,"end":415926,"audio":false},{"filename":"/engine/moveable.lua","crunched":0,"start":415926,"end":436457,"audio":false},{"filename":"/engine/node.lua","crunched":0,"start":436457,"end":452174,"audio":false},{"filename":"/engine/object.lua","crunched":0,"start":452174,"end":452840,"audio":false},{"filename":"/engine/particles.lua","crunched":0,"start":452840,"end":459435,"audio":false},{"filename":"/engine/profile.lua","crunched":0,"start":459435,"end":464008,"audio":false},{"filename":"/engine/save_manager.lua","crunched":0,"start":464008,"end":467802,"audio":false},{"filename":"/engine/sound_manager.lua","crunched":0,"start":467802,"end":474730,"audio":false},{"filename":"/engine/sprite.lua","crunched":0,"start":474730,"end":482696,"audio":false},{"filename":"/engine/string_packer.lua","crunched":0,"start":482696,"end":485476,"audio":false},{"filename":"/engine/text.lua","crunched":0,"start":485476,"end":500432,"audio":false},{"filename":"/engine/ui.lua","crunched":0,"start":500432,"end":545729,"audio":false},{"filename":"/functions/button_callbacks.lua","crunched":0,"start":545729,"end":663219,"audio":false},{"filename":"/functions/common_events.lua","crunched":0,"start":663219,"end":794373,"audio":false},{"filename":"/functions/misc_functions.lua","crunched":0,"start":794373,"end":868245,"audio":false},{"filename":"/functions/state_events.lua","crunched":0,"start":868245,"end":944401,"audio":false},{"filename":"/functions/test_functions.lua","crunched":0,"start":944401,"end":952550,"audio":false},{"filename":"/functions/UI_definitions.lua","crunched":0,"start":952550,"end":1304793,"audio":false},{"filename":"/game.lua","crunched":0,"start":1304793,"end":1542914,"audio":false},{"filename":"/globals.lua","crunched":0,"start":1542914,"end":1560138,"audio":false},{"filename":"/localization/de.lua","crunched":0,"start":1560138,"end":1714819,"audio":false},{"filename":"/localization/en-us.lua","crunched":0,"start":1714819,"end":1861626,"audio":false},{"filename":"/localization/es_419.lua","crunched":0,"start":1861626,"end":2015188,"audio":false},{"filename":"/localization/es_ES.lua","crunched":0,"start":2015188,"end":2168858,"audio":false},{"filename":"/localization/fr.lua","crunched":0,"start":2168858,"end":2326408,"audio":false},{"filename":"/localization/id.lua","crunched":0,"start":2326408,"end":2478065,"audio":false},{"filename":"/localization/it.lua","crunched":0,"start":2478065,"end":2629931,"audio":false},{"filename":"/localization/ja.lua","crunched":0,"start":2629931,"end":2798328,"audio":false},{"filename":"/localization/ko.lua","crunched":0,"start":2798328,"end":2958401,"audio":false},{"filename":"/localization/nl.lua","crunched":0,"start":2958401,"end":3111172,"audio":false},{"filename":"/localization/pl.lua","crunched":0,"start":3111172,"end":3266058,"audio":false},{"filename":"/localization/pt_BR.lua","crunched":0,"start":3266058,"end":3419440,"audio":false},{"filename":"/localization/ru.lua","crunched":0,"start":3419440,"end":3601311,"audio":false},{"filename":"/localization/zh_CN.lua","crunched":0,"start":3601311,"end":3748718,"audio":false},{"filename":"/localization/zh_TW.lua","crunched":0,"start":3748718,"end":3895760,"audio":false},{"filename":"/main.lua","crunched":0,"start":3895760,"end":3911969,"audio":false},{"filename":"/resources/.DS_Store","crunched":0,"start":3911969,"end":3918117,"audio":false},{"filename":"/resources/fonts/GoNotoCJKCore.ttf","crunched":0,"start":3918117,"end":22418089,"audio":false},{"filename":"/resources/fonts/GoNotoCurrent-Bold.ttf","crunched":0,"start":22418089,"end":36952133,"audio":false},{"filename":"/resources/fonts/m6x11plus.ttf","crunched":0,"start":36952133,"end":36987198,"audio":false},{"filename":"/resources/fonts/NotoSans-Bold.ttf","crunched":0,"start":36987198,"end":37569802,"audio":false},{"filename":"/resources/fonts/NotoSansJP-Bold.ttf","crunched":0,"start":37569802,"end":43297630,"audio":false},{"filename":"/resources/fonts/NotoSansKR-Bold.ttf","crunched":0,"start":43297630,"end":49488454,"audio":false},{"filename":"/resources/fonts/NotoSansSC-Bold.ttf","crunched":0,"start":49488454,"end":60038570,"audio":false},{"filename":"/resources/fonts/NotoSansTC-Bold.ttf","crunched":0,"start":60038570,"end":67143882,"audio":false},{"filename":"/resources/gamecontrollerdb.txt","crunched":0,"start":67143882,"end":67541706,"audio":false},{"filename":"/resources/shaders/background.fs","crunched":0,"start":67541706,"end":67544226,"audio":false},{"filename":"/resources/shaders/booster.fs","crunched":0,"start":67544226,"end":67549549,"audio":false},{"filename":"/resources/shaders/CRT.fs","crunched":0,"start":67549549,"end":67556819,"audio":false},{"filename":"/resources/shaders/debuff.fs","crunched":0,"start":67556819,"end":67561983,"audio":false},{"filename":"/resources/shaders/dissolve.fs","crunched":0,"start":67561983,"end":67566252,"audio":false},{"filename":"/resources/shaders/flame.fs","crunched":0,"start":67566252,"end":67569101,"audio":false},{"filename":"/resources/shaders/flash.fs","crunched":0,"start":67569101,"end":67570002,"audio":false},{"filename":"/resources/shaders/foil.fs","crunched":0,"start":67570002,"end":67575937,"audio":false},{"filename":"/resources/shaders/gold_seal.fs","crunched":0,"start":67575937,"end":67576738,"audio":false},{"filename":"/resources/shaders/holo.fs","crunched":0,"start":67576738,"end":67582745,"audio":false},{"filename":"/resources/shaders/hologram.fs","crunched":0,"start":67582745,"end":67588507,"audio":false},{"filename":"/resources/shaders/negative.fs","crunched":0,"start":67588507,"end":67593401,"audio":false},{"filename":"/resources/shaders/negative_shine.fs","crunched":0,"start":67593401,"end":67598311,"audio":false},{"filename":"/resources/shaders/played.fs","crunched":0,"start":67598311,"end":67603101,"audio":false},{"filename":"/resources/shaders/polychrome.fs","crunched":0,"start":67603101,"end":67608927,"audio":false},{"filename":"/resources/shaders/skew.fs","crunched":0,"start":67608927,"end":67609598,"audio":false},{"filename":"/resources/shaders/splash.fs","crunched":0,"start":67609598,"end":67612205,"audio":false},{"filename":"/resources/shaders/vortex.fs","crunched":0,"start":67612205,"end":67613016,"audio":false},{"filename":"/resources/shaders/voucher.fs","crunched":0,"start":67613016,"end":67617845,"audio":false},{"filename":"/resources/sounds/ambientFire1.ogg","crunched":0,"start":67617845,"end":68096176,"audio":true},{"filename":"/resources/sounds/ambientFire2.ogg","crunched":0,"start":68096176,"end":68604673,"audio":true},{"filename":"/resources/sounds/ambientFire3.ogg","crunched":0,"start":68604673,"end":69108230,"audio":true},{"filename":"/resources/sounds/ambientOrgan1.ogg","crunched":0,"start":69108230,"end":69489183,"audio":true},{"filename":"/resources/sounds/button.ogg","crunched":0,"start":69489183,"end":69497316,"audio":true},{"filename":"/resources/sounds/cancel.ogg","crunched":0,"start":69497316,"end":69507396,"audio":true},{"filename":"/resources/sounds/card1.ogg","crunched":0,"start":69507396,"end":69521334,"audio":true},{"filename":"/resources/sounds/card3.ogg","crunched":0,"start":69521334,"end":69533206,"audio":true},{"filename":"/resources/sounds/cardFan2.ogg","crunched":0,"start":69533206,"end":69549675,"audio":true},{"filename":"/resources/sounds/cardSlide1.ogg","crunched":0,"start":69549675,"end":69560603,"audio":true},{"filename":"/resources/sounds/cardSlide2.ogg","crunched":0,"start":69560603,"end":69570486,"audio":true},{"filename":"/resources/sounds/chips1.ogg","crunched":0,"start":69570486,"end":69579470,"audio":true},{"filename":"/resources/sounds/chips2.ogg","crunched":0,"start":69579470,"end":69591587,"audio":true},{"filename":"/resources/sounds/coin1.ogg","crunched":0,"start":69591587,"end":69602896,"audio":true},{"filename":"/resources/sounds/coin2.ogg","crunched":0,"start":69602896,"end":69612622,"audio":true},{"filename":"/resources/sounds/coin3.ogg","crunched":0,"start":69612622,"end":69624285,"audio":true},{"filename":"/resources/sounds/coin4.ogg","crunched":0,"start":69624285,"end":69634810,"audio":true},{"filename":"/resources/sounds/coin5.ogg","crunched":0,"start":69634810,"end":69647912,"audio":true},{"filename":"/resources/sounds/coin6.ogg","crunched":0,"start":69647912,"end":69665963,"audio":true},{"filename":"/resources/sounds/coin7.ogg","crunched":0,"start":69665963,"end":69677278,"audio":true},{"filename":"/resources/sounds/crumple1.ogg","crunched":0,"start":69677278,"end":69691462,"audio":true},{"filename":"/resources/sounds/crumple2.ogg","crunched":0,"start":69691462,"end":69705798,"audio":true},{"filename":"/resources/sounds/crumple3.ogg","crunched":0,"start":69705798,"end":69719082,"audio":true},{"filename":"/resources/sounds/crumple4.ogg","crunched":0,"start":69719082,"end":69732214,"audio":true},{"filename":"/resources/sounds/crumple5.ogg","crunched":0,"start":69732214,"end":69746020,"audio":true},{"filename":"/resources/sounds/crumpleLong1.ogg","crunched":0,"start":69746020,"end":69797158,"audio":true},{"filename":"/resources/sounds/crumpleLong2.ogg","crunched":0,"start":69797158,"end":69851900,"audio":true},{"filename":"/resources/sounds/explosion1.ogg","crunched":0,"start":69851900,"end":69900326,"audio":true},{"filename":"/resources/sounds/explosion_buildup1.ogg","crunched":0,"start":69900326,"end":69932177,"audio":true},{"filename":"/resources/sounds/explosion_release1.ogg","crunched":0,"start":69932177,"end":69964175,"audio":true},{"filename":"/resources/sounds/foil1.ogg","crunched":0,"start":69964175,"end":69972941,"audio":true},{"filename":"/resources/sounds/foil2.ogg","crunched":0,"start":69972941,"end":69982483,"audio":true},{"filename":"/resources/sounds/generic1.ogg","crunched":0,"start":69982483,"end":69989618,"audio":true},{"filename":"/resources/sounds/glass1.ogg","crunched":0,"start":69989618,"end":70006572,"audio":true},{"filename":"/resources/sounds/glass2.ogg","crunched":0,"start":70006572,"end":70023369,"audio":true},{"filename":"/resources/sounds/glass3.ogg","crunched":0,"start":70023369,"end":70039941,"audio":true},{"filename":"/resources/sounds/glass4.ogg","crunched":0,"start":70039941,"end":70057445,"audio":true},{"filename":"/resources/sounds/glass5.ogg","crunched":0,"start":70057445,"end":70074580,"audio":true},{"filename":"/resources/sounds/glass6.ogg","crunched":0,"start":70074580,"end":70092625,"audio":true},{"filename":"/resources/sounds/gold_seal.ogg","crunched":0,"start":70092625,"end":70105909,"audio":true},{"filename":"/resources/sounds/gong.ogg","crunched":0,"start":70105909,"end":70124054,"audio":true},{"filename":"/resources/sounds/highlight1.ogg","crunched":0,"start":70124054,"end":70131241,"audio":true},{"filename":"/resources/sounds/highlight2.ogg","crunched":0,"start":70131241,"end":70144625,"audio":true},{"filename":"/resources/sounds/holo1.ogg","crunched":0,"start":70144625,"end":70157180,"audio":true},{"filename":"/resources/sounds/introPad1.ogg","crunched":0,"start":70157180,"end":70491198,"audio":true},{"filename":"/resources/sounds/magic_crumple.ogg","crunched":0,"start":70491198,"end":70577327,"audio":true},{"filename":"/resources/sounds/magic_crumple2.ogg","crunched":0,"start":70577327,"end":70612657,"audio":true},{"filename":"/resources/sounds/magic_crumple3.ogg","crunched":0,"start":70612657,"end":70637087,"audio":true},{"filename":"/resources/sounds/multhit1.ogg","crunched":0,"start":70637087,"end":70649169,"audio":true},{"filename":"/resources/sounds/multhit2.ogg","crunched":0,"start":70649169,"end":70664121,"audio":true},{"filename":"/resources/sounds/music1.ogg","crunched":0,"start":70664121,"end":73602863,"audio":true},{"filename":"/resources/sounds/music2.ogg","crunched":0,"start":73602863,"end":76218132,"audio":true},{"filename":"/resources/sounds/music3.ogg","crunched":0,"start":76218132,"end":78729190,"audio":true},{"filename":"/resources/sounds/music4.ogg","crunched":0,"start":78729190,"end":81537587,"audio":true},{"filename":"/resources/sounds/music5.ogg","crunched":0,"start":81537587,"end":84383415,"audio":true},{"filename":"/resources/sounds/negative.ogg","crunched":0,"start":84383415,"end":84396613,"audio":true},{"filename":"/resources/sounds/other1.ogg","crunched":0,"start":84396613,"end":84408761,"audio":true},{"filename":"/resources/sounds/paper1.ogg","crunched":0,"start":84408761,"end":84414033,"audio":true},{"filename":"/resources/sounds/polychrome1.ogg","crunched":0,"start":84414033,"end":84444054,"audio":true},{"filename":"/resources/sounds/slice1.ogg","crunched":0,"start":84444054,"end":84452551,"audio":true},{"filename":"/resources/sounds/splash_buildup.ogg","crunched":0,"start":84452551,"end":84792110,"audio":true},{"filename":"/resources/sounds/tarot1.ogg","crunched":0,"start":84792110,"end":84801231,"audio":true},{"filename":"/resources/sounds/tarot2.ogg","crunched":0,"start":84801231,"end":84812053,"audio":true},{"filename":"/resources/sounds/timpani.ogg","crunched":0,"start":84812053,"end":84826244,"audio":true},{"filename":"/resources/sounds/voice1.ogg","crunched":0,"start":84826244,"end":84833328,"audio":true},{"filename":"/resources/sounds/voice10.ogg","crunched":0,"start":84833328,"end":84840419,"audio":true},{"filename":"/resources/sounds/voice11.ogg","crunched":0,"start":84840419,"end":84847408,"audio":true},{"filename":"/resources/sounds/voice2.ogg","crunched":0,"start":84847408,"end":84854428,"audio":true},{"filename":"/resources/sounds/voice3.ogg","crunched":0,"start":84854428,"end":84861527,"audio":true},{"filename":"/resources/sounds/voice4.ogg","crunched":0,"start":84861527,"end":84868890,"audio":true},{"filename":"/resources/sounds/voice5.ogg","crunched":0,"start":84868890,"end":84876085,"audio":true},{"filename":"/resources/sounds/voice6.ogg","crunched":0,"start":84876085,"end":84883204,"audio":true},{"filename":"/resources/sounds/voice7.ogg","crunched":0,"start":84883204,"end":84890265,"audio":true},{"filename":"/resources/sounds/voice8.ogg","crunched":0,"start":84890265,"end":84897429,"audio":true},{"filename":"/resources/sounds/voice9.ogg","crunched":0,"start":84897429,"end":84904595,"audio":true},{"filename":"/resources/sounds/whoosh.ogg","crunched":0,"start":84904595,"end":84914507,"audio":true},{"filename":"/resources/sounds/whoosh1.ogg","crunched":0,"start":84914507,"end":84927409,"audio":true},{"filename":"/resources/sounds/whoosh2.ogg","crunched":0,"start":84927409,"end":84940257,"audio":true},{"filename":"/resources/sounds/whoosh_long.ogg","crunched":0,"start":84940257,"end":85054438,"audio":true},{"filename":"/resources/sounds/win.ogg","crunched":0,"start":85054438,"end":85091004,"audio":true},{"filename":"/resources/textures/1x/8BitDeck.png","crunched":0,"start":85091004,"end":85152143,"audio":false},{"filename":"/resources/textures/1x/8BitDeck_opt2.png","crunched":0,"start":85152143,"end":85224678,"audio":false},{"filename":"/resources/textures/1x/balatro.png","crunched":0,"start":85224678,"end":85268216,"audio":false},{"filename":"/resources/textures/1x/balatro_alt.png","crunched":0,"start":85268216,"end":85303036,"audio":false},{"filename":"/resources/textures/1x/BlindChips.png","crunched":0,"start":85303036,"end":85482911,"audio":false},{"filename":"/resources/textures/1x/boosters.png","crunched":0,"start":85482911,"end":85682708,"audio":false},{"filename":"/resources/textures/1x/chips.png","crunched":0,"start":85682708,"end":85689947,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AC_1.png","crunched":0,"start":85689947,"end":85698775,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AC_2.png","crunched":0,"start":85698775,"end":85707601,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AU_1.png","crunched":0,"start":85707601,"end":85714960,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AU_2.png","crunched":0,"start":85714960,"end":85724098,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_BUG_1.png","crunched":0,"start":85724098,"end":85734430,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_BUG_2.png","crunched":0,"start":85734430,"end":85745995,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_C7_1.png","crunched":0,"start":85745995,"end":85755297,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_C7_2.png","crunched":0,"start":85755297,"end":85764575,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CL_1.png","crunched":0,"start":85764575,"end":85773895,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CL_2.png","crunched":0,"start":85773895,"end":85782683,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CR_1.png","crunched":0,"start":85782683,"end":85791417,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CR_2.png","crunched":0,"start":85791417,"end":85800826,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CYP_1.png","crunched":0,"start":85800826,"end":85809585,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CYP_2.png","crunched":0,"start":85809585,"end":85818362,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_D2_1.png","crunched":0,"start":85818362,"end":85827091,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_D2_2.png","crunched":0,"start":85827091,"end":85835875,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DBD_1.png","crunched":0,"start":85835875,"end":85845001,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DBD_2.png","crunched":0,"start":85845001,"end":85854373,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DS_1.png","crunched":0,"start":85854373,"end":85862268,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DS_2.png","crunched":0,"start":85862268,"end":85870188,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DTD_1.png","crunched":0,"start":85870188,"end":85878218,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DTD_2.png","crunched":0,"start":85878218,"end":85886350,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_EG_1.png","crunched":0,"start":85886350,"end":85892193,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_EG_2.png","crunched":0,"start":85892193,"end":85898283,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_FO_1.png","crunched":0,"start":85898283,"end":85907609,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_FO_2.png","crunched":0,"start":85907609,"end":85917250,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_PC_1.png","crunched":0,"start":85917250,"end":85925402,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_PC_2.png","crunched":0,"start":85925402,"end":85933874,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_R_1.png","crunched":0,"start":85933874,"end":85945241,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_R_2.png","crunched":0,"start":85945241,"end":85957227,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SK_1.png","crunched":0,"start":85957227,"end":85967692,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SK_2.png","crunched":0,"start":85967692,"end":85978039,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STP_1.png","crunched":0,"start":85978039,"end":85986644,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STP_2.png","crunched":0,"start":85986644,"end":85995253,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STS_1.png","crunched":0,"start":85995253,"end":86004712,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STS_2.png","crunched":0,"start":86004712,"end":86014883,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SV_1.png","crunched":0,"start":86014883,"end":86024497,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SV_2.png","crunched":0,"start":86024497,"end":86034744,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TBoI_1.png","crunched":0,"start":86034744,"end":86042822,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TBoI_2.png","crunched":0,"start":86042822,"end":86050561,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TW_1.png","crunched":0,"start":86050561,"end":86059770,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TW_2.png","crunched":0,"start":86059770,"end":86068855,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_VS_1.png","crunched":0,"start":86068855,"end":86076317,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_VS_2.png","crunched":0,"start":86076317,"end":86085469,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_WF_1.png","crunched":0,"start":86085469,"end":86094077,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_WF_2.png","crunched":0,"start":86094077,"end":86104225,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_XR_1.png","crunched":0,"start":86104225,"end":86114034,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_XR_2.png","crunched":0,"start":86114034,"end":86123774,"audio":false},{"filename":"/resources/textures/1x/Enhancers.png","crunched":0,"start":86123774,"end":86203125,"audio":false},{"filename":"/resources/textures/1x/gamepad_ui.png","crunched":0,"start":86203125,"end":86244242,"audio":false},{"filename":"/resources/textures/1x/icons.png","crunched":0,"start":86244242,"end":86257754,"audio":false},{"filename":"/resources/textures/1x/Jokers.png","crunched":0,"start":86257754,"end":86923005,"audio":false},{"filename":"/resources/textures/1x/localthunk-logo.png","crunched":0,"start":86923005,"end":87080825,"audio":false},{"filename":"/resources/textures/1x/playstack-logo.png","crunched":0,"start":87080825,"end":87254612,"audio":false},{"filename":"/resources/textures/1x/ShopSignAnimation.png","crunched":0,"start":87254612,"end":87268768,"audio":false},{"filename":"/resources/textures/1x/stickers.png","crunched":0,"start":87268768,"end":87278243,"audio":false},{"filename":"/resources/textures/1x/tags.png","crunched":0,"start":87278243,"end":87289036,"audio":false},{"filename":"/resources/textures/1x/Tarots.png","crunched":0,"start":87289036,"end":87420708,"audio":false},{"filename":"/resources/textures/1x/ui_assets.png","crunched":0,"start":87420708,"end":87422303,"audio":false},{"filename":"/resources/textures/1x/ui_assets_opt2.png","crunched":0,"start":87422303,"end":87423883,"audio":false},{"filename":"/resources/textures/1x/Vouchers.png","crunched":0,"start":87423883,"end":87517627,"audio":false},{"filename":"/resources/textures/2x/8BitDeck.png","crunched":0,"start":87517627,"end":87677765,"audio":false},{"filename":"/resources/textures/2x/8BitDeck_opt2.png","crunched":0,"start":87677765,"end":87847426,"audio":false},{"filename":"/resources/textures/2x/balatro.png","crunched":0,"start":87847426,"end":87925241,"audio":false},{"filename":"/resources/textures/2x/balatro_alt.png","crunched":0,"start":87925241,"end":87992147,"audio":false},{"filename":"/resources/textures/2x/BlindChips.png","crunched":0,"start":87992147,"end":88495313,"audio":false},{"filename":"/resources/textures/2x/boosters.png","crunched":0,"start":88495313,"end":88830512,"audio":false},{"filename":"/resources/textures/2x/chips.png","crunched":0,"start":88830512,"end":88844178,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AC_1.png","crunched":0,"start":88844178,"end":88861493,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AC_2.png","crunched":0,"start":88861493,"end":88878845,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AU_1.png","crunched":0,"start":88878845,"end":88894537,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AU_2.png","crunched":0,"start":88894537,"end":88911694,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_BUG_1.png","crunched":0,"start":88911694,"end":88930668,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_BUG_2.png","crunched":0,"start":88930668,"end":88950829,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_C7_1.png","crunched":0,"start":88950829,"end":88968278,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_C7_2.png","crunched":0,"start":88968278,"end":88986016,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CL_1.png","crunched":0,"start":88986016,"end":89003936,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CL_2.png","crunched":0,"start":89003936,"end":89020967,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CR_1.png","crunched":0,"start":89020967,"end":89037824,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CR_2.png","crunched":0,"start":89037824,"end":89055275,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CYP_1.png","crunched":0,"start":89055275,"end":89073181,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CYP_2.png","crunched":0,"start":89073181,"end":89091030,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_D2_1.png","crunched":0,"start":89091030,"end":89107934,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_D2_2.png","crunched":0,"start":89107934,"end":89124892,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DBD_1.png","crunched":0,"start":89124892,"end":89142493,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DBD_2.png","crunched":0,"start":89142493,"end":89160299,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DS_1.png","crunched":0,"start":89160299,"end":89176914,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DS_2.png","crunched":0,"start":89176914,"end":89193556,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DTD_1.png","crunched":0,"start":89193556,"end":89209171,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DTD_2.png","crunched":0,"start":89209171,"end":89224943,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_EG_1.png","crunched":0,"start":89224943,"end":89238434,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_EG_2.png","crunched":0,"start":89238434,"end":89252272,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_FO_1.png","crunched":0,"start":89252272,"end":89270171,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_FO_2.png","crunched":0,"start":89270171,"end":89288509,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_PC_1.png","crunched":0,"start":89288509,"end":89305529,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_PC_2.png","crunched":0,"start":89305529,"end":89322572,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_R_1.png","crunched":0,"start":89322572,"end":89343180,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_R_2.png","crunched":0,"start":89343180,"end":89364992,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SK_1.png","crunched":0,"start":89364992,"end":89384606,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SK_2.png","crunched":0,"start":89384606,"end":89403276,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STP_1.png","crunched":0,"start":89403276,"end":89420235,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STP_2.png","crunched":0,"start":89420235,"end":89437232,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STS_1.png","crunched":0,"start":89437232,"end":89455286,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STS_2.png","crunched":0,"start":89455286,"end":89474574,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SV_1.png","crunched":0,"start":89474574,"end":89492206,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SV_2.png","crunched":0,"start":89492206,"end":89510478,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TBoI_1.png","crunched":0,"start":89510478,"end":89526884,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TBoI_2.png","crunched":0,"start":89526884,"end":89543268,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TW_1.png","crunched":0,"start":89543268,"end":89560480,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TW_2.png","crunched":0,"start":89560480,"end":89577672,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_VS_1.png","crunched":0,"start":89577672,"end":89593211,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_VS_2.png","crunched":0,"start":89593211,"end":89610433,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_WF_1.png","crunched":0,"start":89610433,"end":89627968,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_WF_2.png","crunched":0,"start":89627968,"end":89646911,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_XR_1.png","crunched":0,"start":89646911,"end":89665549,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_XR_2.png","crunched":0,"start":89665549,"end":89683267,"audio":false},{"filename":"/resources/textures/2x/Enhancers.png","crunched":0,"start":89683267,"end":89830309,"audio":false},{"filename":"/resources/textures/2x/gamepad_ui.png","crunched":0,"start":89830309,"end":89948128,"audio":false},{"filename":"/resources/textures/2x/icons.png","crunched":0,"start":89948128,"end":89980401,"audio":false},{"filename":"/resources/textures/2x/Jokers.png","crunched":0,"start":89980401,"end":91371515,"audio":false},{"filename":"/resources/textures/2x/localthunk-logo.png","crunched":0,"start":91371515,"end":91872265,"audio":false},{"filename":"/resources/textures/2x/playstack-logo.png","crunched":0,"start":91872265,"end":92330849,"audio":false},{"filename":"/resources/textures/2x/ShopSignAnimation.png","crunched":0,"start":92330849,"end":92366668,"audio":false},{"filename":"/resources/textures/2x/stickers.png","crunched":0,"start":92366668,"end":92394626,"audio":false},{"filename":"/resources/textures/2x/tags.png","crunched":0,"start":92394626,"end":92415099,"audio":false},{"filename":"/resources/textures/2x/Tarots.png","crunched":0,"start":92415099,"end":92700406,"audio":false},{"filename":"/resources/textures/2x/ui_assets.png","crunched":0,"start":92700406,"end":92703841,"audio":false},{"filename":"/resources/textures/2x/ui_assets_opt2.png","crunched":0,"start":92703841,"end":92707276,"audio":false},{"filename":"/resources/textures/2x/Vouchers.png","crunched":0,"start":92707276,"end":92923280,"audio":false},{"filename":"/resources/textures/README.txt","crunched":0,"start":92923280,"end":92923709,"audio":false},{"filename":"/tag.lua","crunched":0,"start":92923709,"end":92948848,"audio":false},{"filename":"/version.jkr","crunched":0,"start":92948848,"end":92948933,"audio":false}]});
})();
