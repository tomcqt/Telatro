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
  loadPackage({"package_uuid":"b2592368-11a8-419e-bfca-fc5887d154ef","remote_package_size":92936666,"files":[{"filename":"/back.lua","crunched":0,"start":0,"end":12555,"audio":false},{"filename":"/blind.lua","crunched":0,"start":12555,"end":40089,"audio":false},{"filename":"/card.lua","crunched":0,"start":40089,"end":282640,"audio":false},{"filename":"/card_character.lua","crunched":0,"start":282640,"end":287998,"audio":false},{"filename":"/cardarea.lua","crunched":0,"start":287998,"end":320080,"audio":false},{"filename":"/challenges.lua","crunched":0,"start":320080,"end":344012,"audio":false},{"filename":"/conf.lua","crunched":0,"start":344012,"end":344260,"audio":false},{"filename":"/engine/animatedsprite.lua","crunched":0,"start":344260,"end":347532,"audio":false},{"filename":"/engine/controller.lua","crunched":0,"start":347532,"end":408186,"audio":false},{"filename":"/engine/event.lua","crunched":0,"start":408186,"end":415220,"audio":false},{"filename":"/engine/http_manager.lua","crunched":0,"start":415220,"end":415890,"audio":false},{"filename":"/engine/moveable.lua","crunched":0,"start":415890,"end":436421,"audio":false},{"filename":"/engine/node.lua","crunched":0,"start":436421,"end":452138,"audio":false},{"filename":"/engine/object.lua","crunched":0,"start":452138,"end":452804,"audio":false},{"filename":"/engine/particles.lua","crunched":0,"start":452804,"end":459399,"audio":false},{"filename":"/engine/profile.lua","crunched":0,"start":459399,"end":463972,"audio":false},{"filename":"/engine/save_manager.lua","crunched":0,"start":463972,"end":467766,"audio":false},{"filename":"/engine/sound_manager.lua","crunched":0,"start":467766,"end":474694,"audio":false},{"filename":"/engine/sprite.lua","crunched":0,"start":474694,"end":482660,"audio":false},{"filename":"/engine/string_packer.lua","crunched":0,"start":482660,"end":485440,"audio":false},{"filename":"/engine/text.lua","crunched":0,"start":485440,"end":500396,"audio":false},{"filename":"/engine/ui.lua","crunched":0,"start":500396,"end":545693,"audio":false},{"filename":"/functions/UI_definitions.lua","crunched":0,"start":545693,"end":897936,"audio":false},{"filename":"/functions/button_callbacks.lua","crunched":0,"start":897936,"end":1015426,"audio":false},{"filename":"/functions/common_events.lua","crunched":0,"start":1015426,"end":1146580,"audio":false},{"filename":"/functions/misc_functions.lua","crunched":0,"start":1146580,"end":1220128,"audio":false},{"filename":"/functions/state_events.lua","crunched":0,"start":1220128,"end":1296090,"audio":false},{"filename":"/functions/test_functions.lua","crunched":0,"start":1296090,"end":1304239,"audio":false},{"filename":"/game.lua","crunched":0,"start":1304239,"end":1541611,"audio":false},{"filename":"/globals.lua","crunched":0,"start":1541611,"end":1558309,"audio":false},{"filename":"/localization/de.lua","crunched":0,"start":1558309,"end":1712990,"audio":false},{"filename":"/localization/en-us.lua","crunched":0,"start":1712990,"end":1859753,"audio":false},{"filename":"/localization/es_419.lua","crunched":0,"start":1859753,"end":2013315,"audio":false},{"filename":"/localization/es_ES.lua","crunched":0,"start":2013315,"end":2166985,"audio":false},{"filename":"/localization/fr.lua","crunched":0,"start":2166985,"end":2324535,"audio":false},{"filename":"/localization/id.lua","crunched":0,"start":2324535,"end":2476192,"audio":false},{"filename":"/localization/it.lua","crunched":0,"start":2476192,"end":2628058,"audio":false},{"filename":"/localization/ja.lua","crunched":0,"start":2628058,"end":2796455,"audio":false},{"filename":"/localization/ko.lua","crunched":0,"start":2796455,"end":2956528,"audio":false},{"filename":"/localization/nl.lua","crunched":0,"start":2956528,"end":3109299,"audio":false},{"filename":"/localization/pl.lua","crunched":0,"start":3109299,"end":3264185,"audio":false},{"filename":"/localization/pt_BR.lua","crunched":0,"start":3264185,"end":3417567,"audio":false},{"filename":"/localization/ru.lua","crunched":0,"start":3417567,"end":3599438,"audio":false},{"filename":"/localization/zh_CN.lua","crunched":0,"start":3599438,"end":3746845,"audio":false},{"filename":"/localization/zh_TW.lua","crunched":0,"start":3746845,"end":3893887,"audio":false},{"filename":"/main.lua","crunched":0,"start":3893887,"end":3905900,"audio":false},{"filename":"/resources/fonts/GoNotoCJKCore.ttf","crunched":0,"start":3905900,"end":22405872,"audio":false},{"filename":"/resources/fonts/GoNotoCurrent-Bold.ttf","crunched":0,"start":22405872,"end":36939916,"audio":false},{"filename":"/resources/fonts/NotoSans-Bold.ttf","crunched":0,"start":36939916,"end":37522520,"audio":false},{"filename":"/resources/fonts/NotoSansJP-Bold.ttf","crunched":0,"start":37522520,"end":43250348,"audio":false},{"filename":"/resources/fonts/NotoSansKR-Bold.ttf","crunched":0,"start":43250348,"end":49441172,"audio":false},{"filename":"/resources/fonts/NotoSansSC-Bold.ttf","crunched":0,"start":49441172,"end":59991288,"audio":false},{"filename":"/resources/fonts/NotoSansTC-Bold.ttf","crunched":0,"start":59991288,"end":67096600,"audio":false},{"filename":"/resources/fonts/m6x11plus.ttf","crunched":0,"start":67096600,"end":67131665,"audio":false},{"filename":"/resources/gamecontrollerdb.txt","crunched":0,"start":67131665,"end":67529489,"audio":false},{"filename":"/resources/shaders/CRT.fs","crunched":0,"start":67529489,"end":67536759,"audio":false},{"filename":"/resources/shaders/background.fs","crunched":0,"start":67536759,"end":67539279,"audio":false},{"filename":"/resources/shaders/booster.fs","crunched":0,"start":67539279,"end":67544602,"audio":false},{"filename":"/resources/shaders/debuff.fs","crunched":0,"start":67544602,"end":67549766,"audio":false},{"filename":"/resources/shaders/dissolve.fs","crunched":0,"start":67549766,"end":67554035,"audio":false},{"filename":"/resources/shaders/flame.fs","crunched":0,"start":67554035,"end":67556884,"audio":false},{"filename":"/resources/shaders/flash.fs","crunched":0,"start":67556884,"end":67557785,"audio":false},{"filename":"/resources/shaders/foil.fs","crunched":0,"start":67557785,"end":67563720,"audio":false},{"filename":"/resources/shaders/gold_seal.fs","crunched":0,"start":67563720,"end":67564521,"audio":false},{"filename":"/resources/shaders/holo.fs","crunched":0,"start":67564521,"end":67570528,"audio":false},{"filename":"/resources/shaders/hologram.fs","crunched":0,"start":67570528,"end":67576290,"audio":false},{"filename":"/resources/shaders/negative.fs","crunched":0,"start":67576290,"end":67581184,"audio":false},{"filename":"/resources/shaders/negative_shine.fs","crunched":0,"start":67581184,"end":67586094,"audio":false},{"filename":"/resources/shaders/played.fs","crunched":0,"start":67586094,"end":67590884,"audio":false},{"filename":"/resources/shaders/polychrome.fs","crunched":0,"start":67590884,"end":67596710,"audio":false},{"filename":"/resources/shaders/skew.fs","crunched":0,"start":67596710,"end":67597381,"audio":false},{"filename":"/resources/shaders/splash.fs","crunched":0,"start":67597381,"end":67599988,"audio":false},{"filename":"/resources/shaders/vortex.fs","crunched":0,"start":67599988,"end":67600799,"audio":false},{"filename":"/resources/shaders/voucher.fs","crunched":0,"start":67600799,"end":67605628,"audio":false},{"filename":"/resources/sounds/ambientFire1.ogg","crunched":0,"start":67605628,"end":68083959,"audio":true},{"filename":"/resources/sounds/ambientFire2.ogg","crunched":0,"start":68083959,"end":68592456,"audio":true},{"filename":"/resources/sounds/ambientFire3.ogg","crunched":0,"start":68592456,"end":69096013,"audio":true},{"filename":"/resources/sounds/ambientOrgan1.ogg","crunched":0,"start":69096013,"end":69476966,"audio":true},{"filename":"/resources/sounds/button.ogg","crunched":0,"start":69476966,"end":69485099,"audio":true},{"filename":"/resources/sounds/cancel.ogg","crunched":0,"start":69485099,"end":69495179,"audio":true},{"filename":"/resources/sounds/card1.ogg","crunched":0,"start":69495179,"end":69509117,"audio":true},{"filename":"/resources/sounds/card3.ogg","crunched":0,"start":69509117,"end":69520989,"audio":true},{"filename":"/resources/sounds/cardFan2.ogg","crunched":0,"start":69520989,"end":69537458,"audio":true},{"filename":"/resources/sounds/cardSlide1.ogg","crunched":0,"start":69537458,"end":69548386,"audio":true},{"filename":"/resources/sounds/cardSlide2.ogg","crunched":0,"start":69548386,"end":69558269,"audio":true},{"filename":"/resources/sounds/chips1.ogg","crunched":0,"start":69558269,"end":69567253,"audio":true},{"filename":"/resources/sounds/chips2.ogg","crunched":0,"start":69567253,"end":69579370,"audio":true},{"filename":"/resources/sounds/coin1.ogg","crunched":0,"start":69579370,"end":69590679,"audio":true},{"filename":"/resources/sounds/coin2.ogg","crunched":0,"start":69590679,"end":69600405,"audio":true},{"filename":"/resources/sounds/coin3.ogg","crunched":0,"start":69600405,"end":69612068,"audio":true},{"filename":"/resources/sounds/coin4.ogg","crunched":0,"start":69612068,"end":69622593,"audio":true},{"filename":"/resources/sounds/coin5.ogg","crunched":0,"start":69622593,"end":69635695,"audio":true},{"filename":"/resources/sounds/coin6.ogg","crunched":0,"start":69635695,"end":69653746,"audio":true},{"filename":"/resources/sounds/coin7.ogg","crunched":0,"start":69653746,"end":69665061,"audio":true},{"filename":"/resources/sounds/crumple1.ogg","crunched":0,"start":69665061,"end":69679245,"audio":true},{"filename":"/resources/sounds/crumple2.ogg","crunched":0,"start":69679245,"end":69693581,"audio":true},{"filename":"/resources/sounds/crumple3.ogg","crunched":0,"start":69693581,"end":69706865,"audio":true},{"filename":"/resources/sounds/crumple4.ogg","crunched":0,"start":69706865,"end":69719997,"audio":true},{"filename":"/resources/sounds/crumple5.ogg","crunched":0,"start":69719997,"end":69733803,"audio":true},{"filename":"/resources/sounds/crumpleLong1.ogg","crunched":0,"start":69733803,"end":69784941,"audio":true},{"filename":"/resources/sounds/crumpleLong2.ogg","crunched":0,"start":69784941,"end":69839683,"audio":true},{"filename":"/resources/sounds/explosion1.ogg","crunched":0,"start":69839683,"end":69888109,"audio":true},{"filename":"/resources/sounds/explosion_buildup1.ogg","crunched":0,"start":69888109,"end":69919960,"audio":true},{"filename":"/resources/sounds/explosion_release1.ogg","crunched":0,"start":69919960,"end":69951958,"audio":true},{"filename":"/resources/sounds/foil1.ogg","crunched":0,"start":69951958,"end":69960724,"audio":true},{"filename":"/resources/sounds/foil2.ogg","crunched":0,"start":69960724,"end":69970266,"audio":true},{"filename":"/resources/sounds/generic1.ogg","crunched":0,"start":69970266,"end":69977401,"audio":true},{"filename":"/resources/sounds/glass1.ogg","crunched":0,"start":69977401,"end":69994355,"audio":true},{"filename":"/resources/sounds/glass2.ogg","crunched":0,"start":69994355,"end":70011152,"audio":true},{"filename":"/resources/sounds/glass3.ogg","crunched":0,"start":70011152,"end":70027724,"audio":true},{"filename":"/resources/sounds/glass4.ogg","crunched":0,"start":70027724,"end":70045228,"audio":true},{"filename":"/resources/sounds/glass5.ogg","crunched":0,"start":70045228,"end":70062363,"audio":true},{"filename":"/resources/sounds/glass6.ogg","crunched":0,"start":70062363,"end":70080408,"audio":true},{"filename":"/resources/sounds/gold_seal.ogg","crunched":0,"start":70080408,"end":70093692,"audio":true},{"filename":"/resources/sounds/gong.ogg","crunched":0,"start":70093692,"end":70111837,"audio":true},{"filename":"/resources/sounds/highlight1.ogg","crunched":0,"start":70111837,"end":70119024,"audio":true},{"filename":"/resources/sounds/highlight2.ogg","crunched":0,"start":70119024,"end":70132408,"audio":true},{"filename":"/resources/sounds/holo1.ogg","crunched":0,"start":70132408,"end":70144963,"audio":true},{"filename":"/resources/sounds/introPad1.ogg","crunched":0,"start":70144963,"end":70478981,"audio":true},{"filename":"/resources/sounds/magic_crumple.ogg","crunched":0,"start":70478981,"end":70565110,"audio":true},{"filename":"/resources/sounds/magic_crumple2.ogg","crunched":0,"start":70565110,"end":70600440,"audio":true},{"filename":"/resources/sounds/magic_crumple3.ogg","crunched":0,"start":70600440,"end":70624870,"audio":true},{"filename":"/resources/sounds/multhit1.ogg","crunched":0,"start":70624870,"end":70636952,"audio":true},{"filename":"/resources/sounds/multhit2.ogg","crunched":0,"start":70636952,"end":70651904,"audio":true},{"filename":"/resources/sounds/music1.ogg","crunched":0,"start":70651904,"end":73590646,"audio":true},{"filename":"/resources/sounds/music2.ogg","crunched":0,"start":73590646,"end":76205915,"audio":true},{"filename":"/resources/sounds/music3.ogg","crunched":0,"start":76205915,"end":78716973,"audio":true},{"filename":"/resources/sounds/music4.ogg","crunched":0,"start":78716973,"end":81525370,"audio":true},{"filename":"/resources/sounds/music5.ogg","crunched":0,"start":81525370,"end":84371198,"audio":true},{"filename":"/resources/sounds/negative.ogg","crunched":0,"start":84371198,"end":84384396,"audio":true},{"filename":"/resources/sounds/other1.ogg","crunched":0,"start":84384396,"end":84396544,"audio":true},{"filename":"/resources/sounds/paper1.ogg","crunched":0,"start":84396544,"end":84401816,"audio":true},{"filename":"/resources/sounds/polychrome1.ogg","crunched":0,"start":84401816,"end":84431837,"audio":true},{"filename":"/resources/sounds/slice1.ogg","crunched":0,"start":84431837,"end":84440334,"audio":true},{"filename":"/resources/sounds/splash_buildup.ogg","crunched":0,"start":84440334,"end":84779893,"audio":true},{"filename":"/resources/sounds/tarot1.ogg","crunched":0,"start":84779893,"end":84789014,"audio":true},{"filename":"/resources/sounds/tarot2.ogg","crunched":0,"start":84789014,"end":84799836,"audio":true},{"filename":"/resources/sounds/timpani.ogg","crunched":0,"start":84799836,"end":84814027,"audio":true},{"filename":"/resources/sounds/voice1.ogg","crunched":0,"start":84814027,"end":84821111,"audio":true},{"filename":"/resources/sounds/voice10.ogg","crunched":0,"start":84821111,"end":84828202,"audio":true},{"filename":"/resources/sounds/voice11.ogg","crunched":0,"start":84828202,"end":84835191,"audio":true},{"filename":"/resources/sounds/voice2.ogg","crunched":0,"start":84835191,"end":84842211,"audio":true},{"filename":"/resources/sounds/voice3.ogg","crunched":0,"start":84842211,"end":84849310,"audio":true},{"filename":"/resources/sounds/voice4.ogg","crunched":0,"start":84849310,"end":84856673,"audio":true},{"filename":"/resources/sounds/voice5.ogg","crunched":0,"start":84856673,"end":84863868,"audio":true},{"filename":"/resources/sounds/voice6.ogg","crunched":0,"start":84863868,"end":84870987,"audio":true},{"filename":"/resources/sounds/voice7.ogg","crunched":0,"start":84870987,"end":84878048,"audio":true},{"filename":"/resources/sounds/voice8.ogg","crunched":0,"start":84878048,"end":84885212,"audio":true},{"filename":"/resources/sounds/voice9.ogg","crunched":0,"start":84885212,"end":84892378,"audio":true},{"filename":"/resources/sounds/whoosh.ogg","crunched":0,"start":84892378,"end":84902290,"audio":true},{"filename":"/resources/sounds/whoosh1.ogg","crunched":0,"start":84902290,"end":84915192,"audio":true},{"filename":"/resources/sounds/whoosh2.ogg","crunched":0,"start":84915192,"end":84928040,"audio":true},{"filename":"/resources/sounds/whoosh_long.ogg","crunched":0,"start":84928040,"end":85042221,"audio":true},{"filename":"/resources/sounds/win.ogg","crunched":0,"start":85042221,"end":85078787,"audio":true},{"filename":"/resources/textures/1x/8BitDeck.png","crunched":0,"start":85078787,"end":85139926,"audio":false},{"filename":"/resources/textures/1x/8BitDeck_opt2.png","crunched":0,"start":85139926,"end":85212461,"audio":false},{"filename":"/resources/textures/1x/BlindChips.png","crunched":0,"start":85212461,"end":85392336,"audio":false},{"filename":"/resources/textures/1x/Enhancers.png","crunched":0,"start":85392336,"end":85471687,"audio":false},{"filename":"/resources/textures/1x/Jokers.png","crunched":0,"start":85471687,"end":86136938,"audio":false},{"filename":"/resources/textures/1x/ShopSignAnimation.png","crunched":0,"start":86136938,"end":86151094,"audio":false},{"filename":"/resources/textures/1x/Tarots.png","crunched":0,"start":86151094,"end":86282766,"audio":false},{"filename":"/resources/textures/1x/Vouchers.png","crunched":0,"start":86282766,"end":86376510,"audio":false},{"filename":"/resources/textures/1x/balatro.png","crunched":0,"start":86376510,"end":86420048,"audio":false},{"filename":"/resources/textures/1x/balatro_alt.png","crunched":0,"start":86420048,"end":86454868,"audio":false},{"filename":"/resources/textures/1x/boosters.png","crunched":0,"start":86454868,"end":86654665,"audio":false},{"filename":"/resources/textures/1x/chips.png","crunched":0,"start":86654665,"end":86661904,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AC_1.png","crunched":0,"start":86661904,"end":86670732,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AC_2.png","crunched":0,"start":86670732,"end":86679558,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AU_1.png","crunched":0,"start":86679558,"end":86686917,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AU_2.png","crunched":0,"start":86686917,"end":86696055,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_BUG_1.png","crunched":0,"start":86696055,"end":86706387,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_BUG_2.png","crunched":0,"start":86706387,"end":86717952,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_C7_1.png","crunched":0,"start":86717952,"end":86727254,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_C7_2.png","crunched":0,"start":86727254,"end":86736532,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CL_1.png","crunched":0,"start":86736532,"end":86745852,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CL_2.png","crunched":0,"start":86745852,"end":86754640,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CR_1.png","crunched":0,"start":86754640,"end":86763374,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CR_2.png","crunched":0,"start":86763374,"end":86772783,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CYP_1.png","crunched":0,"start":86772783,"end":86781542,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CYP_2.png","crunched":0,"start":86781542,"end":86790319,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_D2_1.png","crunched":0,"start":86790319,"end":86799048,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_D2_2.png","crunched":0,"start":86799048,"end":86807832,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DBD_1.png","crunched":0,"start":86807832,"end":86816958,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DBD_2.png","crunched":0,"start":86816958,"end":86826330,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DS_1.png","crunched":0,"start":86826330,"end":86834225,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DS_2.png","crunched":0,"start":86834225,"end":86842145,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DTD_1.png","crunched":0,"start":86842145,"end":86850175,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DTD_2.png","crunched":0,"start":86850175,"end":86858307,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_EG_1.png","crunched":0,"start":86858307,"end":86864150,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_EG_2.png","crunched":0,"start":86864150,"end":86870240,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_FO_1.png","crunched":0,"start":86870240,"end":86879566,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_FO_2.png","crunched":0,"start":86879566,"end":86889207,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_PC_1.png","crunched":0,"start":86889207,"end":86897359,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_PC_2.png","crunched":0,"start":86897359,"end":86905831,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_R_1.png","crunched":0,"start":86905831,"end":86917198,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_R_2.png","crunched":0,"start":86917198,"end":86929184,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SK_1.png","crunched":0,"start":86929184,"end":86939649,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SK_2.png","crunched":0,"start":86939649,"end":86949996,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STP_1.png","crunched":0,"start":86949996,"end":86958601,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STP_2.png","crunched":0,"start":86958601,"end":86967210,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STS_1.png","crunched":0,"start":86967210,"end":86976669,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STS_2.png","crunched":0,"start":86976669,"end":86986840,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SV_1.png","crunched":0,"start":86986840,"end":86996454,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SV_2.png","crunched":0,"start":86996454,"end":87006701,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TBoI_1.png","crunched":0,"start":87006701,"end":87014779,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TBoI_2.png","crunched":0,"start":87014779,"end":87022518,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TW_1.png","crunched":0,"start":87022518,"end":87031727,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TW_2.png","crunched":0,"start":87031727,"end":87040812,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_VS_1.png","crunched":0,"start":87040812,"end":87048274,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_VS_2.png","crunched":0,"start":87048274,"end":87057426,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_WF_1.png","crunched":0,"start":87057426,"end":87066034,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_WF_2.png","crunched":0,"start":87066034,"end":87076182,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_XR_1.png","crunched":0,"start":87076182,"end":87085991,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_XR_2.png","crunched":0,"start":87085991,"end":87095731,"audio":false},{"filename":"/resources/textures/1x/gamepad_ui.png","crunched":0,"start":87095731,"end":87136848,"audio":false},{"filename":"/resources/textures/1x/icons.png","crunched":0,"start":87136848,"end":87150360,"audio":false},{"filename":"/resources/textures/1x/localthunk-logo.png","crunched":0,"start":87150360,"end":87308180,"audio":false},{"filename":"/resources/textures/1x/playstack-logo.png","crunched":0,"start":87308180,"end":87481967,"audio":false},{"filename":"/resources/textures/1x/stickers.png","crunched":0,"start":87481967,"end":87491442,"audio":false},{"filename":"/resources/textures/1x/tags.png","crunched":0,"start":87491442,"end":87502235,"audio":false},{"filename":"/resources/textures/1x/ui_assets.png","crunched":0,"start":87502235,"end":87503830,"audio":false},{"filename":"/resources/textures/1x/ui_assets_opt2.png","crunched":0,"start":87503830,"end":87505410,"audio":false},{"filename":"/resources/textures/2x/8BitDeck.png","crunched":0,"start":87505410,"end":87665548,"audio":false},{"filename":"/resources/textures/2x/8BitDeck_opt2.png","crunched":0,"start":87665548,"end":87835209,"audio":false},{"filename":"/resources/textures/2x/BlindChips.png","crunched":0,"start":87835209,"end":88338375,"audio":false},{"filename":"/resources/textures/2x/Enhancers.png","crunched":0,"start":88338375,"end":88485417,"audio":false},{"filename":"/resources/textures/2x/Jokers.png","crunched":0,"start":88485417,"end":89876531,"audio":false},{"filename":"/resources/textures/2x/ShopSignAnimation.png","crunched":0,"start":89876531,"end":89912350,"audio":false},{"filename":"/resources/textures/2x/Tarots.png","crunched":0,"start":89912350,"end":90197657,"audio":false},{"filename":"/resources/textures/2x/Vouchers.png","crunched":0,"start":90197657,"end":90413661,"audio":false},{"filename":"/resources/textures/2x/balatro.png","crunched":0,"start":90413661,"end":90491476,"audio":false},{"filename":"/resources/textures/2x/balatro_alt.png","crunched":0,"start":90491476,"end":90558382,"audio":false},{"filename":"/resources/textures/2x/boosters.png","crunched":0,"start":90558382,"end":90893581,"audio":false},{"filename":"/resources/textures/2x/chips.png","crunched":0,"start":90893581,"end":90907247,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AC_1.png","crunched":0,"start":90907247,"end":90924562,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AC_2.png","crunched":0,"start":90924562,"end":90941914,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AU_1.png","crunched":0,"start":90941914,"end":90957606,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AU_2.png","crunched":0,"start":90957606,"end":90974763,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_BUG_1.png","crunched":0,"start":90974763,"end":90993737,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_BUG_2.png","crunched":0,"start":90993737,"end":91013898,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_C7_1.png","crunched":0,"start":91013898,"end":91031347,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_C7_2.png","crunched":0,"start":91031347,"end":91049085,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CL_1.png","crunched":0,"start":91049085,"end":91067005,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CL_2.png","crunched":0,"start":91067005,"end":91084036,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CR_1.png","crunched":0,"start":91084036,"end":91100893,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CR_2.png","crunched":0,"start":91100893,"end":91118344,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CYP_1.png","crunched":0,"start":91118344,"end":91136250,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CYP_2.png","crunched":0,"start":91136250,"end":91154099,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_D2_1.png","crunched":0,"start":91154099,"end":91171003,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_D2_2.png","crunched":0,"start":91171003,"end":91187961,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DBD_1.png","crunched":0,"start":91187961,"end":91205562,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DBD_2.png","crunched":0,"start":91205562,"end":91223368,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DS_1.png","crunched":0,"start":91223368,"end":91239983,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DS_2.png","crunched":0,"start":91239983,"end":91256625,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DTD_1.png","crunched":0,"start":91256625,"end":91272240,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DTD_2.png","crunched":0,"start":91272240,"end":91288012,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_EG_1.png","crunched":0,"start":91288012,"end":91301503,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_EG_2.png","crunched":0,"start":91301503,"end":91315341,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_FO_1.png","crunched":0,"start":91315341,"end":91333240,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_FO_2.png","crunched":0,"start":91333240,"end":91351578,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_PC_1.png","crunched":0,"start":91351578,"end":91368598,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_PC_2.png","crunched":0,"start":91368598,"end":91385641,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_R_1.png","crunched":0,"start":91385641,"end":91406249,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_R_2.png","crunched":0,"start":91406249,"end":91428061,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SK_1.png","crunched":0,"start":91428061,"end":91447675,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SK_2.png","crunched":0,"start":91447675,"end":91466345,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STP_1.png","crunched":0,"start":91466345,"end":91483304,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STP_2.png","crunched":0,"start":91483304,"end":91500301,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STS_1.png","crunched":0,"start":91500301,"end":91518355,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STS_2.png","crunched":0,"start":91518355,"end":91537643,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SV_1.png","crunched":0,"start":91537643,"end":91555275,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SV_2.png","crunched":0,"start":91555275,"end":91573547,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TBoI_1.png","crunched":0,"start":91573547,"end":91589953,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TBoI_2.png","crunched":0,"start":91589953,"end":91606337,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TW_1.png","crunched":0,"start":91606337,"end":91623549,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TW_2.png","crunched":0,"start":91623549,"end":91640741,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_VS_1.png","crunched":0,"start":91640741,"end":91656280,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_VS_2.png","crunched":0,"start":91656280,"end":91673502,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_WF_1.png","crunched":0,"start":91673502,"end":91691037,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_WF_2.png","crunched":0,"start":91691037,"end":91709980,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_XR_1.png","crunched":0,"start":91709980,"end":91728618,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_XR_2.png","crunched":0,"start":91728618,"end":91746336,"audio":false},{"filename":"/resources/textures/2x/gamepad_ui.png","crunched":0,"start":91746336,"end":91864155,"audio":false},{"filename":"/resources/textures/2x/icons.png","crunched":0,"start":91864155,"end":91896428,"audio":false},{"filename":"/resources/textures/2x/localthunk-logo.png","crunched":0,"start":91896428,"end":92397178,"audio":false},{"filename":"/resources/textures/2x/playstack-logo.png","crunched":0,"start":92397178,"end":92855762,"audio":false},{"filename":"/resources/textures/2x/stickers.png","crunched":0,"start":92855762,"end":92883720,"audio":false},{"filename":"/resources/textures/2x/tags.png","crunched":0,"start":92883720,"end":92904193,"audio":false},{"filename":"/resources/textures/2x/ui_assets.png","crunched":0,"start":92904193,"end":92907628,"audio":false},{"filename":"/resources/textures/2x/ui_assets_opt2.png","crunched":0,"start":92907628,"end":92911063,"audio":false},{"filename":"/resources/textures/README.txt","crunched":0,"start":92911063,"end":92911492,"audio":false},{"filename":"/tag.lua","crunched":0,"start":92911492,"end":92936631,"audio":false},{"filename":"/version.jkr","crunched":0,"start":92936631,"end":92936666,"audio":false}]});
})();
