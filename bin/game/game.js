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
  loadPackage({"package_uuid":"62136b77-346a-42bc-b021-2ebaa2d6785e","remote_package_size":92936940,"files":[{"filename":"/back.lua","crunched":0,"start":0,"end":12555,"audio":false},{"filename":"/blind.lua","crunched":0,"start":12555,"end":40089,"audio":false},{"filename":"/card.lua","crunched":0,"start":40089,"end":282640,"audio":false},{"filename":"/card_character.lua","crunched":0,"start":282640,"end":287998,"audio":false},{"filename":"/cardarea.lua","crunched":0,"start":287998,"end":320080,"audio":false},{"filename":"/challenges.lua","crunched":0,"start":320080,"end":344012,"audio":false},{"filename":"/conf.lua","crunched":0,"start":344012,"end":344296,"audio":false},{"filename":"/engine/animatedsprite.lua","crunched":0,"start":344296,"end":347568,"audio":false},{"filename":"/engine/controller.lua","crunched":0,"start":347568,"end":408222,"audio":false},{"filename":"/engine/event.lua","crunched":0,"start":408222,"end":415256,"audio":false},{"filename":"/engine/http_manager.lua","crunched":0,"start":415256,"end":415926,"audio":false},{"filename":"/engine/moveable.lua","crunched":0,"start":415926,"end":436457,"audio":false},{"filename":"/engine/node.lua","crunched":0,"start":436457,"end":452174,"audio":false},{"filename":"/engine/object.lua","crunched":0,"start":452174,"end":452840,"audio":false},{"filename":"/engine/particles.lua","crunched":0,"start":452840,"end":459435,"audio":false},{"filename":"/engine/profile.lua","crunched":0,"start":459435,"end":464008,"audio":false},{"filename":"/engine/save_manager.lua","crunched":0,"start":464008,"end":467802,"audio":false},{"filename":"/engine/sound_manager.lua","crunched":0,"start":467802,"end":474730,"audio":false},{"filename":"/engine/sprite.lua","crunched":0,"start":474730,"end":482696,"audio":false},{"filename":"/engine/string_packer.lua","crunched":0,"start":482696,"end":485476,"audio":false},{"filename":"/engine/text.lua","crunched":0,"start":485476,"end":500432,"audio":false},{"filename":"/engine/ui.lua","crunched":0,"start":500432,"end":545729,"audio":false},{"filename":"/functions/UI_definitions.lua","crunched":0,"start":545729,"end":897972,"audio":false},{"filename":"/functions/button_callbacks.lua","crunched":0,"start":897972,"end":1015462,"audio":false},{"filename":"/functions/common_events.lua","crunched":0,"start":1015462,"end":1146616,"audio":false},{"filename":"/functions/misc_functions.lua","crunched":0,"start":1146616,"end":1220164,"audio":false},{"filename":"/functions/state_events.lua","crunched":0,"start":1220164,"end":1296320,"audio":false},{"filename":"/functions/test_functions.lua","crunched":0,"start":1296320,"end":1304469,"audio":false},{"filename":"/game.lua","crunched":0,"start":1304469,"end":1541841,"audio":false},{"filename":"/globals.lua","crunched":0,"start":1541841,"end":1558539,"audio":false},{"filename":"/localization/de.lua","crunched":0,"start":1558539,"end":1713220,"audio":false},{"filename":"/localization/en-us.lua","crunched":0,"start":1713220,"end":1860027,"audio":false},{"filename":"/localization/es_419.lua","crunched":0,"start":1860027,"end":2013589,"audio":false},{"filename":"/localization/es_ES.lua","crunched":0,"start":2013589,"end":2167259,"audio":false},{"filename":"/localization/fr.lua","crunched":0,"start":2167259,"end":2324809,"audio":false},{"filename":"/localization/id.lua","crunched":0,"start":2324809,"end":2476466,"audio":false},{"filename":"/localization/it.lua","crunched":0,"start":2476466,"end":2628332,"audio":false},{"filename":"/localization/ja.lua","crunched":0,"start":2628332,"end":2796729,"audio":false},{"filename":"/localization/ko.lua","crunched":0,"start":2796729,"end":2956802,"audio":false},{"filename":"/localization/nl.lua","crunched":0,"start":2956802,"end":3109573,"audio":false},{"filename":"/localization/pl.lua","crunched":0,"start":3109573,"end":3264459,"audio":false},{"filename":"/localization/pt_BR.lua","crunched":0,"start":3264459,"end":3417841,"audio":false},{"filename":"/localization/ru.lua","crunched":0,"start":3417841,"end":3599712,"audio":false},{"filename":"/localization/zh_CN.lua","crunched":0,"start":3599712,"end":3747119,"audio":false},{"filename":"/localization/zh_TW.lua","crunched":0,"start":3747119,"end":3894161,"audio":false},{"filename":"/main.lua","crunched":0,"start":3894161,"end":3906174,"audio":false},{"filename":"/resources/fonts/GoNotoCJKCore.ttf","crunched":0,"start":3906174,"end":22406146,"audio":false},{"filename":"/resources/fonts/GoNotoCurrent-Bold.ttf","crunched":0,"start":22406146,"end":36940190,"audio":false},{"filename":"/resources/fonts/NotoSans-Bold.ttf","crunched":0,"start":36940190,"end":37522794,"audio":false},{"filename":"/resources/fonts/NotoSansJP-Bold.ttf","crunched":0,"start":37522794,"end":43250622,"audio":false},{"filename":"/resources/fonts/NotoSansKR-Bold.ttf","crunched":0,"start":43250622,"end":49441446,"audio":false},{"filename":"/resources/fonts/NotoSansSC-Bold.ttf","crunched":0,"start":49441446,"end":59991562,"audio":false},{"filename":"/resources/fonts/NotoSansTC-Bold.ttf","crunched":0,"start":59991562,"end":67096874,"audio":false},{"filename":"/resources/fonts/m6x11plus.ttf","crunched":0,"start":67096874,"end":67131939,"audio":false},{"filename":"/resources/gamecontrollerdb.txt","crunched":0,"start":67131939,"end":67529763,"audio":false},{"filename":"/resources/shaders/CRT.fs","crunched":0,"start":67529763,"end":67537033,"audio":false},{"filename":"/resources/shaders/background.fs","crunched":0,"start":67537033,"end":67539553,"audio":false},{"filename":"/resources/shaders/booster.fs","crunched":0,"start":67539553,"end":67544876,"audio":false},{"filename":"/resources/shaders/debuff.fs","crunched":0,"start":67544876,"end":67550040,"audio":false},{"filename":"/resources/shaders/dissolve.fs","crunched":0,"start":67550040,"end":67554309,"audio":false},{"filename":"/resources/shaders/flame.fs","crunched":0,"start":67554309,"end":67557158,"audio":false},{"filename":"/resources/shaders/flash.fs","crunched":0,"start":67557158,"end":67558059,"audio":false},{"filename":"/resources/shaders/foil.fs","crunched":0,"start":67558059,"end":67563994,"audio":false},{"filename":"/resources/shaders/gold_seal.fs","crunched":0,"start":67563994,"end":67564795,"audio":false},{"filename":"/resources/shaders/holo.fs","crunched":0,"start":67564795,"end":67570802,"audio":false},{"filename":"/resources/shaders/hologram.fs","crunched":0,"start":67570802,"end":67576564,"audio":false},{"filename":"/resources/shaders/negative.fs","crunched":0,"start":67576564,"end":67581458,"audio":false},{"filename":"/resources/shaders/negative_shine.fs","crunched":0,"start":67581458,"end":67586368,"audio":false},{"filename":"/resources/shaders/played.fs","crunched":0,"start":67586368,"end":67591158,"audio":false},{"filename":"/resources/shaders/polychrome.fs","crunched":0,"start":67591158,"end":67596984,"audio":false},{"filename":"/resources/shaders/skew.fs","crunched":0,"start":67596984,"end":67597655,"audio":false},{"filename":"/resources/shaders/splash.fs","crunched":0,"start":67597655,"end":67600262,"audio":false},{"filename":"/resources/shaders/vortex.fs","crunched":0,"start":67600262,"end":67601073,"audio":false},{"filename":"/resources/shaders/voucher.fs","crunched":0,"start":67601073,"end":67605902,"audio":false},{"filename":"/resources/sounds/ambientFire1.ogg","crunched":0,"start":67605902,"end":68084233,"audio":true},{"filename":"/resources/sounds/ambientFire2.ogg","crunched":0,"start":68084233,"end":68592730,"audio":true},{"filename":"/resources/sounds/ambientFire3.ogg","crunched":0,"start":68592730,"end":69096287,"audio":true},{"filename":"/resources/sounds/ambientOrgan1.ogg","crunched":0,"start":69096287,"end":69477240,"audio":true},{"filename":"/resources/sounds/button.ogg","crunched":0,"start":69477240,"end":69485373,"audio":true},{"filename":"/resources/sounds/cancel.ogg","crunched":0,"start":69485373,"end":69495453,"audio":true},{"filename":"/resources/sounds/card1.ogg","crunched":0,"start":69495453,"end":69509391,"audio":true},{"filename":"/resources/sounds/card3.ogg","crunched":0,"start":69509391,"end":69521263,"audio":true},{"filename":"/resources/sounds/cardFan2.ogg","crunched":0,"start":69521263,"end":69537732,"audio":true},{"filename":"/resources/sounds/cardSlide1.ogg","crunched":0,"start":69537732,"end":69548660,"audio":true},{"filename":"/resources/sounds/cardSlide2.ogg","crunched":0,"start":69548660,"end":69558543,"audio":true},{"filename":"/resources/sounds/chips1.ogg","crunched":0,"start":69558543,"end":69567527,"audio":true},{"filename":"/resources/sounds/chips2.ogg","crunched":0,"start":69567527,"end":69579644,"audio":true},{"filename":"/resources/sounds/coin1.ogg","crunched":0,"start":69579644,"end":69590953,"audio":true},{"filename":"/resources/sounds/coin2.ogg","crunched":0,"start":69590953,"end":69600679,"audio":true},{"filename":"/resources/sounds/coin3.ogg","crunched":0,"start":69600679,"end":69612342,"audio":true},{"filename":"/resources/sounds/coin4.ogg","crunched":0,"start":69612342,"end":69622867,"audio":true},{"filename":"/resources/sounds/coin5.ogg","crunched":0,"start":69622867,"end":69635969,"audio":true},{"filename":"/resources/sounds/coin6.ogg","crunched":0,"start":69635969,"end":69654020,"audio":true},{"filename":"/resources/sounds/coin7.ogg","crunched":0,"start":69654020,"end":69665335,"audio":true},{"filename":"/resources/sounds/crumple1.ogg","crunched":0,"start":69665335,"end":69679519,"audio":true},{"filename":"/resources/sounds/crumple2.ogg","crunched":0,"start":69679519,"end":69693855,"audio":true},{"filename":"/resources/sounds/crumple3.ogg","crunched":0,"start":69693855,"end":69707139,"audio":true},{"filename":"/resources/sounds/crumple4.ogg","crunched":0,"start":69707139,"end":69720271,"audio":true},{"filename":"/resources/sounds/crumple5.ogg","crunched":0,"start":69720271,"end":69734077,"audio":true},{"filename":"/resources/sounds/crumpleLong1.ogg","crunched":0,"start":69734077,"end":69785215,"audio":true},{"filename":"/resources/sounds/crumpleLong2.ogg","crunched":0,"start":69785215,"end":69839957,"audio":true},{"filename":"/resources/sounds/explosion1.ogg","crunched":0,"start":69839957,"end":69888383,"audio":true},{"filename":"/resources/sounds/explosion_buildup1.ogg","crunched":0,"start":69888383,"end":69920234,"audio":true},{"filename":"/resources/sounds/explosion_release1.ogg","crunched":0,"start":69920234,"end":69952232,"audio":true},{"filename":"/resources/sounds/foil1.ogg","crunched":0,"start":69952232,"end":69960998,"audio":true},{"filename":"/resources/sounds/foil2.ogg","crunched":0,"start":69960998,"end":69970540,"audio":true},{"filename":"/resources/sounds/generic1.ogg","crunched":0,"start":69970540,"end":69977675,"audio":true},{"filename":"/resources/sounds/glass1.ogg","crunched":0,"start":69977675,"end":69994629,"audio":true},{"filename":"/resources/sounds/glass2.ogg","crunched":0,"start":69994629,"end":70011426,"audio":true},{"filename":"/resources/sounds/glass3.ogg","crunched":0,"start":70011426,"end":70027998,"audio":true},{"filename":"/resources/sounds/glass4.ogg","crunched":0,"start":70027998,"end":70045502,"audio":true},{"filename":"/resources/sounds/glass5.ogg","crunched":0,"start":70045502,"end":70062637,"audio":true},{"filename":"/resources/sounds/glass6.ogg","crunched":0,"start":70062637,"end":70080682,"audio":true},{"filename":"/resources/sounds/gold_seal.ogg","crunched":0,"start":70080682,"end":70093966,"audio":true},{"filename":"/resources/sounds/gong.ogg","crunched":0,"start":70093966,"end":70112111,"audio":true},{"filename":"/resources/sounds/highlight1.ogg","crunched":0,"start":70112111,"end":70119298,"audio":true},{"filename":"/resources/sounds/highlight2.ogg","crunched":0,"start":70119298,"end":70132682,"audio":true},{"filename":"/resources/sounds/holo1.ogg","crunched":0,"start":70132682,"end":70145237,"audio":true},{"filename":"/resources/sounds/introPad1.ogg","crunched":0,"start":70145237,"end":70479255,"audio":true},{"filename":"/resources/sounds/magic_crumple.ogg","crunched":0,"start":70479255,"end":70565384,"audio":true},{"filename":"/resources/sounds/magic_crumple2.ogg","crunched":0,"start":70565384,"end":70600714,"audio":true},{"filename":"/resources/sounds/magic_crumple3.ogg","crunched":0,"start":70600714,"end":70625144,"audio":true},{"filename":"/resources/sounds/multhit1.ogg","crunched":0,"start":70625144,"end":70637226,"audio":true},{"filename":"/resources/sounds/multhit2.ogg","crunched":0,"start":70637226,"end":70652178,"audio":true},{"filename":"/resources/sounds/music1.ogg","crunched":0,"start":70652178,"end":73590920,"audio":true},{"filename":"/resources/sounds/music2.ogg","crunched":0,"start":73590920,"end":76206189,"audio":true},{"filename":"/resources/sounds/music3.ogg","crunched":0,"start":76206189,"end":78717247,"audio":true},{"filename":"/resources/sounds/music4.ogg","crunched":0,"start":78717247,"end":81525644,"audio":true},{"filename":"/resources/sounds/music5.ogg","crunched":0,"start":81525644,"end":84371472,"audio":true},{"filename":"/resources/sounds/negative.ogg","crunched":0,"start":84371472,"end":84384670,"audio":true},{"filename":"/resources/sounds/other1.ogg","crunched":0,"start":84384670,"end":84396818,"audio":true},{"filename":"/resources/sounds/paper1.ogg","crunched":0,"start":84396818,"end":84402090,"audio":true},{"filename":"/resources/sounds/polychrome1.ogg","crunched":0,"start":84402090,"end":84432111,"audio":true},{"filename":"/resources/sounds/slice1.ogg","crunched":0,"start":84432111,"end":84440608,"audio":true},{"filename":"/resources/sounds/splash_buildup.ogg","crunched":0,"start":84440608,"end":84780167,"audio":true},{"filename":"/resources/sounds/tarot1.ogg","crunched":0,"start":84780167,"end":84789288,"audio":true},{"filename":"/resources/sounds/tarot2.ogg","crunched":0,"start":84789288,"end":84800110,"audio":true},{"filename":"/resources/sounds/timpani.ogg","crunched":0,"start":84800110,"end":84814301,"audio":true},{"filename":"/resources/sounds/voice1.ogg","crunched":0,"start":84814301,"end":84821385,"audio":true},{"filename":"/resources/sounds/voice10.ogg","crunched":0,"start":84821385,"end":84828476,"audio":true},{"filename":"/resources/sounds/voice11.ogg","crunched":0,"start":84828476,"end":84835465,"audio":true},{"filename":"/resources/sounds/voice2.ogg","crunched":0,"start":84835465,"end":84842485,"audio":true},{"filename":"/resources/sounds/voice3.ogg","crunched":0,"start":84842485,"end":84849584,"audio":true},{"filename":"/resources/sounds/voice4.ogg","crunched":0,"start":84849584,"end":84856947,"audio":true},{"filename":"/resources/sounds/voice5.ogg","crunched":0,"start":84856947,"end":84864142,"audio":true},{"filename":"/resources/sounds/voice6.ogg","crunched":0,"start":84864142,"end":84871261,"audio":true},{"filename":"/resources/sounds/voice7.ogg","crunched":0,"start":84871261,"end":84878322,"audio":true},{"filename":"/resources/sounds/voice8.ogg","crunched":0,"start":84878322,"end":84885486,"audio":true},{"filename":"/resources/sounds/voice9.ogg","crunched":0,"start":84885486,"end":84892652,"audio":true},{"filename":"/resources/sounds/whoosh.ogg","crunched":0,"start":84892652,"end":84902564,"audio":true},{"filename":"/resources/sounds/whoosh1.ogg","crunched":0,"start":84902564,"end":84915466,"audio":true},{"filename":"/resources/sounds/whoosh2.ogg","crunched":0,"start":84915466,"end":84928314,"audio":true},{"filename":"/resources/sounds/whoosh_long.ogg","crunched":0,"start":84928314,"end":85042495,"audio":true},{"filename":"/resources/sounds/win.ogg","crunched":0,"start":85042495,"end":85079061,"audio":true},{"filename":"/resources/textures/1x/8BitDeck.png","crunched":0,"start":85079061,"end":85140200,"audio":false},{"filename":"/resources/textures/1x/8BitDeck_opt2.png","crunched":0,"start":85140200,"end":85212735,"audio":false},{"filename":"/resources/textures/1x/BlindChips.png","crunched":0,"start":85212735,"end":85392610,"audio":false},{"filename":"/resources/textures/1x/Enhancers.png","crunched":0,"start":85392610,"end":85471961,"audio":false},{"filename":"/resources/textures/1x/Jokers.png","crunched":0,"start":85471961,"end":86137212,"audio":false},{"filename":"/resources/textures/1x/ShopSignAnimation.png","crunched":0,"start":86137212,"end":86151368,"audio":false},{"filename":"/resources/textures/1x/Tarots.png","crunched":0,"start":86151368,"end":86283040,"audio":false},{"filename":"/resources/textures/1x/Vouchers.png","crunched":0,"start":86283040,"end":86376784,"audio":false},{"filename":"/resources/textures/1x/balatro.png","crunched":0,"start":86376784,"end":86420322,"audio":false},{"filename":"/resources/textures/1x/balatro_alt.png","crunched":0,"start":86420322,"end":86455142,"audio":false},{"filename":"/resources/textures/1x/boosters.png","crunched":0,"start":86455142,"end":86654939,"audio":false},{"filename":"/resources/textures/1x/chips.png","crunched":0,"start":86654939,"end":86662178,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AC_1.png","crunched":0,"start":86662178,"end":86671006,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AC_2.png","crunched":0,"start":86671006,"end":86679832,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AU_1.png","crunched":0,"start":86679832,"end":86687191,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AU_2.png","crunched":0,"start":86687191,"end":86696329,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_BUG_1.png","crunched":0,"start":86696329,"end":86706661,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_BUG_2.png","crunched":0,"start":86706661,"end":86718226,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_C7_1.png","crunched":0,"start":86718226,"end":86727528,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_C7_2.png","crunched":0,"start":86727528,"end":86736806,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CL_1.png","crunched":0,"start":86736806,"end":86746126,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CL_2.png","crunched":0,"start":86746126,"end":86754914,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CR_1.png","crunched":0,"start":86754914,"end":86763648,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CR_2.png","crunched":0,"start":86763648,"end":86773057,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CYP_1.png","crunched":0,"start":86773057,"end":86781816,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CYP_2.png","crunched":0,"start":86781816,"end":86790593,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_D2_1.png","crunched":0,"start":86790593,"end":86799322,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_D2_2.png","crunched":0,"start":86799322,"end":86808106,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DBD_1.png","crunched":0,"start":86808106,"end":86817232,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DBD_2.png","crunched":0,"start":86817232,"end":86826604,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DS_1.png","crunched":0,"start":86826604,"end":86834499,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DS_2.png","crunched":0,"start":86834499,"end":86842419,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DTD_1.png","crunched":0,"start":86842419,"end":86850449,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DTD_2.png","crunched":0,"start":86850449,"end":86858581,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_EG_1.png","crunched":0,"start":86858581,"end":86864424,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_EG_2.png","crunched":0,"start":86864424,"end":86870514,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_FO_1.png","crunched":0,"start":86870514,"end":86879840,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_FO_2.png","crunched":0,"start":86879840,"end":86889481,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_PC_1.png","crunched":0,"start":86889481,"end":86897633,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_PC_2.png","crunched":0,"start":86897633,"end":86906105,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_R_1.png","crunched":0,"start":86906105,"end":86917472,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_R_2.png","crunched":0,"start":86917472,"end":86929458,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SK_1.png","crunched":0,"start":86929458,"end":86939923,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SK_2.png","crunched":0,"start":86939923,"end":86950270,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STP_1.png","crunched":0,"start":86950270,"end":86958875,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STP_2.png","crunched":0,"start":86958875,"end":86967484,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STS_1.png","crunched":0,"start":86967484,"end":86976943,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STS_2.png","crunched":0,"start":86976943,"end":86987114,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SV_1.png","crunched":0,"start":86987114,"end":86996728,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SV_2.png","crunched":0,"start":86996728,"end":87006975,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TBoI_1.png","crunched":0,"start":87006975,"end":87015053,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TBoI_2.png","crunched":0,"start":87015053,"end":87022792,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TW_1.png","crunched":0,"start":87022792,"end":87032001,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TW_2.png","crunched":0,"start":87032001,"end":87041086,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_VS_1.png","crunched":0,"start":87041086,"end":87048548,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_VS_2.png","crunched":0,"start":87048548,"end":87057700,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_WF_1.png","crunched":0,"start":87057700,"end":87066308,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_WF_2.png","crunched":0,"start":87066308,"end":87076456,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_XR_1.png","crunched":0,"start":87076456,"end":87086265,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_XR_2.png","crunched":0,"start":87086265,"end":87096005,"audio":false},{"filename":"/resources/textures/1x/gamepad_ui.png","crunched":0,"start":87096005,"end":87137122,"audio":false},{"filename":"/resources/textures/1x/icons.png","crunched":0,"start":87137122,"end":87150634,"audio":false},{"filename":"/resources/textures/1x/localthunk-logo.png","crunched":0,"start":87150634,"end":87308454,"audio":false},{"filename":"/resources/textures/1x/playstack-logo.png","crunched":0,"start":87308454,"end":87482241,"audio":false},{"filename":"/resources/textures/1x/stickers.png","crunched":0,"start":87482241,"end":87491716,"audio":false},{"filename":"/resources/textures/1x/tags.png","crunched":0,"start":87491716,"end":87502509,"audio":false},{"filename":"/resources/textures/1x/ui_assets.png","crunched":0,"start":87502509,"end":87504104,"audio":false},{"filename":"/resources/textures/1x/ui_assets_opt2.png","crunched":0,"start":87504104,"end":87505684,"audio":false},{"filename":"/resources/textures/2x/8BitDeck.png","crunched":0,"start":87505684,"end":87665822,"audio":false},{"filename":"/resources/textures/2x/8BitDeck_opt2.png","crunched":0,"start":87665822,"end":87835483,"audio":false},{"filename":"/resources/textures/2x/BlindChips.png","crunched":0,"start":87835483,"end":88338649,"audio":false},{"filename":"/resources/textures/2x/Enhancers.png","crunched":0,"start":88338649,"end":88485691,"audio":false},{"filename":"/resources/textures/2x/Jokers.png","crunched":0,"start":88485691,"end":89876805,"audio":false},{"filename":"/resources/textures/2x/ShopSignAnimation.png","crunched":0,"start":89876805,"end":89912624,"audio":false},{"filename":"/resources/textures/2x/Tarots.png","crunched":0,"start":89912624,"end":90197931,"audio":false},{"filename":"/resources/textures/2x/Vouchers.png","crunched":0,"start":90197931,"end":90413935,"audio":false},{"filename":"/resources/textures/2x/balatro.png","crunched":0,"start":90413935,"end":90491750,"audio":false},{"filename":"/resources/textures/2x/balatro_alt.png","crunched":0,"start":90491750,"end":90558656,"audio":false},{"filename":"/resources/textures/2x/boosters.png","crunched":0,"start":90558656,"end":90893855,"audio":false},{"filename":"/resources/textures/2x/chips.png","crunched":0,"start":90893855,"end":90907521,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AC_1.png","crunched":0,"start":90907521,"end":90924836,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AC_2.png","crunched":0,"start":90924836,"end":90942188,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AU_1.png","crunched":0,"start":90942188,"end":90957880,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AU_2.png","crunched":0,"start":90957880,"end":90975037,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_BUG_1.png","crunched":0,"start":90975037,"end":90994011,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_BUG_2.png","crunched":0,"start":90994011,"end":91014172,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_C7_1.png","crunched":0,"start":91014172,"end":91031621,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_C7_2.png","crunched":0,"start":91031621,"end":91049359,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CL_1.png","crunched":0,"start":91049359,"end":91067279,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CL_2.png","crunched":0,"start":91067279,"end":91084310,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CR_1.png","crunched":0,"start":91084310,"end":91101167,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CR_2.png","crunched":0,"start":91101167,"end":91118618,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CYP_1.png","crunched":0,"start":91118618,"end":91136524,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CYP_2.png","crunched":0,"start":91136524,"end":91154373,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_D2_1.png","crunched":0,"start":91154373,"end":91171277,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_D2_2.png","crunched":0,"start":91171277,"end":91188235,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DBD_1.png","crunched":0,"start":91188235,"end":91205836,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DBD_2.png","crunched":0,"start":91205836,"end":91223642,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DS_1.png","crunched":0,"start":91223642,"end":91240257,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DS_2.png","crunched":0,"start":91240257,"end":91256899,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DTD_1.png","crunched":0,"start":91256899,"end":91272514,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DTD_2.png","crunched":0,"start":91272514,"end":91288286,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_EG_1.png","crunched":0,"start":91288286,"end":91301777,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_EG_2.png","crunched":0,"start":91301777,"end":91315615,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_FO_1.png","crunched":0,"start":91315615,"end":91333514,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_FO_2.png","crunched":0,"start":91333514,"end":91351852,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_PC_1.png","crunched":0,"start":91351852,"end":91368872,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_PC_2.png","crunched":0,"start":91368872,"end":91385915,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_R_1.png","crunched":0,"start":91385915,"end":91406523,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_R_2.png","crunched":0,"start":91406523,"end":91428335,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SK_1.png","crunched":0,"start":91428335,"end":91447949,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SK_2.png","crunched":0,"start":91447949,"end":91466619,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STP_1.png","crunched":0,"start":91466619,"end":91483578,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STP_2.png","crunched":0,"start":91483578,"end":91500575,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STS_1.png","crunched":0,"start":91500575,"end":91518629,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STS_2.png","crunched":0,"start":91518629,"end":91537917,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SV_1.png","crunched":0,"start":91537917,"end":91555549,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SV_2.png","crunched":0,"start":91555549,"end":91573821,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TBoI_1.png","crunched":0,"start":91573821,"end":91590227,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TBoI_2.png","crunched":0,"start":91590227,"end":91606611,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TW_1.png","crunched":0,"start":91606611,"end":91623823,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TW_2.png","crunched":0,"start":91623823,"end":91641015,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_VS_1.png","crunched":0,"start":91641015,"end":91656554,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_VS_2.png","crunched":0,"start":91656554,"end":91673776,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_WF_1.png","crunched":0,"start":91673776,"end":91691311,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_WF_2.png","crunched":0,"start":91691311,"end":91710254,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_XR_1.png","crunched":0,"start":91710254,"end":91728892,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_XR_2.png","crunched":0,"start":91728892,"end":91746610,"audio":false},{"filename":"/resources/textures/2x/gamepad_ui.png","crunched":0,"start":91746610,"end":91864429,"audio":false},{"filename":"/resources/textures/2x/icons.png","crunched":0,"start":91864429,"end":91896702,"audio":false},{"filename":"/resources/textures/2x/localthunk-logo.png","crunched":0,"start":91896702,"end":92397452,"audio":false},{"filename":"/resources/textures/2x/playstack-logo.png","crunched":0,"start":92397452,"end":92856036,"audio":false},{"filename":"/resources/textures/2x/stickers.png","crunched":0,"start":92856036,"end":92883994,"audio":false},{"filename":"/resources/textures/2x/tags.png","crunched":0,"start":92883994,"end":92904467,"audio":false},{"filename":"/resources/textures/2x/ui_assets.png","crunched":0,"start":92904467,"end":92907902,"audio":false},{"filename":"/resources/textures/2x/ui_assets_opt2.png","crunched":0,"start":92907902,"end":92911337,"audio":false},{"filename":"/resources/textures/README.txt","crunched":0,"start":92911337,"end":92911766,"audio":false},{"filename":"/tag.lua","crunched":0,"start":92911766,"end":92936905,"audio":false},{"filename":"/version.jkr","crunched":0,"start":92936905,"end":92936940,"audio":false}]});
})();
