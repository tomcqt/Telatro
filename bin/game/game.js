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
  loadPackage({"package_uuid":"8f86a728-8139-4f10-9552-150ae1f353ec","remote_package_size":92936903,"files":[{"filename":"/back.lua","crunched":0,"start":0,"end":12555,"audio":false},{"filename":"/blind.lua","crunched":0,"start":12555,"end":40089,"audio":false},{"filename":"/card.lua","crunched":0,"start":40089,"end":282640,"audio":false},{"filename":"/card_character.lua","crunched":0,"start":282640,"end":287998,"audio":false},{"filename":"/cardarea.lua","crunched":0,"start":287998,"end":320080,"audio":false},{"filename":"/challenges.lua","crunched":0,"start":320080,"end":344012,"audio":false},{"filename":"/conf.lua","crunched":0,"start":344012,"end":344260,"audio":false},{"filename":"/engine/animatedsprite.lua","crunched":0,"start":344260,"end":347532,"audio":false},{"filename":"/engine/controller.lua","crunched":0,"start":347532,"end":408186,"audio":false},{"filename":"/engine/event.lua","crunched":0,"start":408186,"end":415220,"audio":false},{"filename":"/engine/http_manager.lua","crunched":0,"start":415220,"end":415890,"audio":false},{"filename":"/engine/moveable.lua","crunched":0,"start":415890,"end":436421,"audio":false},{"filename":"/engine/node.lua","crunched":0,"start":436421,"end":452138,"audio":false},{"filename":"/engine/object.lua","crunched":0,"start":452138,"end":452804,"audio":false},{"filename":"/engine/particles.lua","crunched":0,"start":452804,"end":459399,"audio":false},{"filename":"/engine/profile.lua","crunched":0,"start":459399,"end":463972,"audio":false},{"filename":"/engine/save_manager.lua","crunched":0,"start":463972,"end":467766,"audio":false},{"filename":"/engine/sound_manager.lua","crunched":0,"start":467766,"end":474694,"audio":false},{"filename":"/engine/sprite.lua","crunched":0,"start":474694,"end":482660,"audio":false},{"filename":"/engine/string_packer.lua","crunched":0,"start":482660,"end":485440,"audio":false},{"filename":"/engine/text.lua","crunched":0,"start":485440,"end":500396,"audio":false},{"filename":"/engine/ui.lua","crunched":0,"start":500396,"end":545693,"audio":false},{"filename":"/functions/UI_definitions.lua","crunched":0,"start":545693,"end":897936,"audio":false},{"filename":"/functions/button_callbacks.lua","crunched":0,"start":897936,"end":1015426,"audio":false},{"filename":"/functions/common_events.lua","crunched":0,"start":1015426,"end":1146580,"audio":false},{"filename":"/functions/misc_functions.lua","crunched":0,"start":1146580,"end":1220128,"audio":false},{"filename":"/functions/state_events.lua","crunched":0,"start":1220128,"end":1296284,"audio":false},{"filename":"/functions/test_functions.lua","crunched":0,"start":1296284,"end":1304433,"audio":false},{"filename":"/game.lua","crunched":0,"start":1304433,"end":1541805,"audio":false},{"filename":"/globals.lua","crunched":0,"start":1541805,"end":1558502,"audio":false},{"filename":"/localization/de.lua","crunched":0,"start":1558502,"end":1713183,"audio":false},{"filename":"/localization/en-us.lua","crunched":0,"start":1713183,"end":1859990,"audio":false},{"filename":"/localization/es_419.lua","crunched":0,"start":1859990,"end":2013552,"audio":false},{"filename":"/localization/es_ES.lua","crunched":0,"start":2013552,"end":2167222,"audio":false},{"filename":"/localization/fr.lua","crunched":0,"start":2167222,"end":2324772,"audio":false},{"filename":"/localization/id.lua","crunched":0,"start":2324772,"end":2476429,"audio":false},{"filename":"/localization/it.lua","crunched":0,"start":2476429,"end":2628295,"audio":false},{"filename":"/localization/ja.lua","crunched":0,"start":2628295,"end":2796692,"audio":false},{"filename":"/localization/ko.lua","crunched":0,"start":2796692,"end":2956765,"audio":false},{"filename":"/localization/nl.lua","crunched":0,"start":2956765,"end":3109536,"audio":false},{"filename":"/localization/pl.lua","crunched":0,"start":3109536,"end":3264422,"audio":false},{"filename":"/localization/pt_BR.lua","crunched":0,"start":3264422,"end":3417804,"audio":false},{"filename":"/localization/ru.lua","crunched":0,"start":3417804,"end":3599675,"audio":false},{"filename":"/localization/zh_CN.lua","crunched":0,"start":3599675,"end":3747082,"audio":false},{"filename":"/localization/zh_TW.lua","crunched":0,"start":3747082,"end":3894124,"audio":false},{"filename":"/main.lua","crunched":0,"start":3894124,"end":3906137,"audio":false},{"filename":"/resources/fonts/GoNotoCJKCore.ttf","crunched":0,"start":3906137,"end":22406109,"audio":false},{"filename":"/resources/fonts/GoNotoCurrent-Bold.ttf","crunched":0,"start":22406109,"end":36940153,"audio":false},{"filename":"/resources/fonts/NotoSans-Bold.ttf","crunched":0,"start":36940153,"end":37522757,"audio":false},{"filename":"/resources/fonts/NotoSansJP-Bold.ttf","crunched":0,"start":37522757,"end":43250585,"audio":false},{"filename":"/resources/fonts/NotoSansKR-Bold.ttf","crunched":0,"start":43250585,"end":49441409,"audio":false},{"filename":"/resources/fonts/NotoSansSC-Bold.ttf","crunched":0,"start":49441409,"end":59991525,"audio":false},{"filename":"/resources/fonts/NotoSansTC-Bold.ttf","crunched":0,"start":59991525,"end":67096837,"audio":false},{"filename":"/resources/fonts/m6x11plus.ttf","crunched":0,"start":67096837,"end":67131902,"audio":false},{"filename":"/resources/gamecontrollerdb.txt","crunched":0,"start":67131902,"end":67529726,"audio":false},{"filename":"/resources/shaders/CRT.fs","crunched":0,"start":67529726,"end":67536996,"audio":false},{"filename":"/resources/shaders/background.fs","crunched":0,"start":67536996,"end":67539516,"audio":false},{"filename":"/resources/shaders/booster.fs","crunched":0,"start":67539516,"end":67544839,"audio":false},{"filename":"/resources/shaders/debuff.fs","crunched":0,"start":67544839,"end":67550003,"audio":false},{"filename":"/resources/shaders/dissolve.fs","crunched":0,"start":67550003,"end":67554272,"audio":false},{"filename":"/resources/shaders/flame.fs","crunched":0,"start":67554272,"end":67557121,"audio":false},{"filename":"/resources/shaders/flash.fs","crunched":0,"start":67557121,"end":67558022,"audio":false},{"filename":"/resources/shaders/foil.fs","crunched":0,"start":67558022,"end":67563957,"audio":false},{"filename":"/resources/shaders/gold_seal.fs","crunched":0,"start":67563957,"end":67564758,"audio":false},{"filename":"/resources/shaders/holo.fs","crunched":0,"start":67564758,"end":67570765,"audio":false},{"filename":"/resources/shaders/hologram.fs","crunched":0,"start":67570765,"end":67576527,"audio":false},{"filename":"/resources/shaders/negative.fs","crunched":0,"start":67576527,"end":67581421,"audio":false},{"filename":"/resources/shaders/negative_shine.fs","crunched":0,"start":67581421,"end":67586331,"audio":false},{"filename":"/resources/shaders/played.fs","crunched":0,"start":67586331,"end":67591121,"audio":false},{"filename":"/resources/shaders/polychrome.fs","crunched":0,"start":67591121,"end":67596947,"audio":false},{"filename":"/resources/shaders/skew.fs","crunched":0,"start":67596947,"end":67597618,"audio":false},{"filename":"/resources/shaders/splash.fs","crunched":0,"start":67597618,"end":67600225,"audio":false},{"filename":"/resources/shaders/vortex.fs","crunched":0,"start":67600225,"end":67601036,"audio":false},{"filename":"/resources/shaders/voucher.fs","crunched":0,"start":67601036,"end":67605865,"audio":false},{"filename":"/resources/sounds/ambientFire1.ogg","crunched":0,"start":67605865,"end":68084196,"audio":true},{"filename":"/resources/sounds/ambientFire2.ogg","crunched":0,"start":68084196,"end":68592693,"audio":true},{"filename":"/resources/sounds/ambientFire3.ogg","crunched":0,"start":68592693,"end":69096250,"audio":true},{"filename":"/resources/sounds/ambientOrgan1.ogg","crunched":0,"start":69096250,"end":69477203,"audio":true},{"filename":"/resources/sounds/button.ogg","crunched":0,"start":69477203,"end":69485336,"audio":true},{"filename":"/resources/sounds/cancel.ogg","crunched":0,"start":69485336,"end":69495416,"audio":true},{"filename":"/resources/sounds/card1.ogg","crunched":0,"start":69495416,"end":69509354,"audio":true},{"filename":"/resources/sounds/card3.ogg","crunched":0,"start":69509354,"end":69521226,"audio":true},{"filename":"/resources/sounds/cardFan2.ogg","crunched":0,"start":69521226,"end":69537695,"audio":true},{"filename":"/resources/sounds/cardSlide1.ogg","crunched":0,"start":69537695,"end":69548623,"audio":true},{"filename":"/resources/sounds/cardSlide2.ogg","crunched":0,"start":69548623,"end":69558506,"audio":true},{"filename":"/resources/sounds/chips1.ogg","crunched":0,"start":69558506,"end":69567490,"audio":true},{"filename":"/resources/sounds/chips2.ogg","crunched":0,"start":69567490,"end":69579607,"audio":true},{"filename":"/resources/sounds/coin1.ogg","crunched":0,"start":69579607,"end":69590916,"audio":true},{"filename":"/resources/sounds/coin2.ogg","crunched":0,"start":69590916,"end":69600642,"audio":true},{"filename":"/resources/sounds/coin3.ogg","crunched":0,"start":69600642,"end":69612305,"audio":true},{"filename":"/resources/sounds/coin4.ogg","crunched":0,"start":69612305,"end":69622830,"audio":true},{"filename":"/resources/sounds/coin5.ogg","crunched":0,"start":69622830,"end":69635932,"audio":true},{"filename":"/resources/sounds/coin6.ogg","crunched":0,"start":69635932,"end":69653983,"audio":true},{"filename":"/resources/sounds/coin7.ogg","crunched":0,"start":69653983,"end":69665298,"audio":true},{"filename":"/resources/sounds/crumple1.ogg","crunched":0,"start":69665298,"end":69679482,"audio":true},{"filename":"/resources/sounds/crumple2.ogg","crunched":0,"start":69679482,"end":69693818,"audio":true},{"filename":"/resources/sounds/crumple3.ogg","crunched":0,"start":69693818,"end":69707102,"audio":true},{"filename":"/resources/sounds/crumple4.ogg","crunched":0,"start":69707102,"end":69720234,"audio":true},{"filename":"/resources/sounds/crumple5.ogg","crunched":0,"start":69720234,"end":69734040,"audio":true},{"filename":"/resources/sounds/crumpleLong1.ogg","crunched":0,"start":69734040,"end":69785178,"audio":true},{"filename":"/resources/sounds/crumpleLong2.ogg","crunched":0,"start":69785178,"end":69839920,"audio":true},{"filename":"/resources/sounds/explosion1.ogg","crunched":0,"start":69839920,"end":69888346,"audio":true},{"filename":"/resources/sounds/explosion_buildup1.ogg","crunched":0,"start":69888346,"end":69920197,"audio":true},{"filename":"/resources/sounds/explosion_release1.ogg","crunched":0,"start":69920197,"end":69952195,"audio":true},{"filename":"/resources/sounds/foil1.ogg","crunched":0,"start":69952195,"end":69960961,"audio":true},{"filename":"/resources/sounds/foil2.ogg","crunched":0,"start":69960961,"end":69970503,"audio":true},{"filename":"/resources/sounds/generic1.ogg","crunched":0,"start":69970503,"end":69977638,"audio":true},{"filename":"/resources/sounds/glass1.ogg","crunched":0,"start":69977638,"end":69994592,"audio":true},{"filename":"/resources/sounds/glass2.ogg","crunched":0,"start":69994592,"end":70011389,"audio":true},{"filename":"/resources/sounds/glass3.ogg","crunched":0,"start":70011389,"end":70027961,"audio":true},{"filename":"/resources/sounds/glass4.ogg","crunched":0,"start":70027961,"end":70045465,"audio":true},{"filename":"/resources/sounds/glass5.ogg","crunched":0,"start":70045465,"end":70062600,"audio":true},{"filename":"/resources/sounds/glass6.ogg","crunched":0,"start":70062600,"end":70080645,"audio":true},{"filename":"/resources/sounds/gold_seal.ogg","crunched":0,"start":70080645,"end":70093929,"audio":true},{"filename":"/resources/sounds/gong.ogg","crunched":0,"start":70093929,"end":70112074,"audio":true},{"filename":"/resources/sounds/highlight1.ogg","crunched":0,"start":70112074,"end":70119261,"audio":true},{"filename":"/resources/sounds/highlight2.ogg","crunched":0,"start":70119261,"end":70132645,"audio":true},{"filename":"/resources/sounds/holo1.ogg","crunched":0,"start":70132645,"end":70145200,"audio":true},{"filename":"/resources/sounds/introPad1.ogg","crunched":0,"start":70145200,"end":70479218,"audio":true},{"filename":"/resources/sounds/magic_crumple.ogg","crunched":0,"start":70479218,"end":70565347,"audio":true},{"filename":"/resources/sounds/magic_crumple2.ogg","crunched":0,"start":70565347,"end":70600677,"audio":true},{"filename":"/resources/sounds/magic_crumple3.ogg","crunched":0,"start":70600677,"end":70625107,"audio":true},{"filename":"/resources/sounds/multhit1.ogg","crunched":0,"start":70625107,"end":70637189,"audio":true},{"filename":"/resources/sounds/multhit2.ogg","crunched":0,"start":70637189,"end":70652141,"audio":true},{"filename":"/resources/sounds/music1.ogg","crunched":0,"start":70652141,"end":73590883,"audio":true},{"filename":"/resources/sounds/music2.ogg","crunched":0,"start":73590883,"end":76206152,"audio":true},{"filename":"/resources/sounds/music3.ogg","crunched":0,"start":76206152,"end":78717210,"audio":true},{"filename":"/resources/sounds/music4.ogg","crunched":0,"start":78717210,"end":81525607,"audio":true},{"filename":"/resources/sounds/music5.ogg","crunched":0,"start":81525607,"end":84371435,"audio":true},{"filename":"/resources/sounds/negative.ogg","crunched":0,"start":84371435,"end":84384633,"audio":true},{"filename":"/resources/sounds/other1.ogg","crunched":0,"start":84384633,"end":84396781,"audio":true},{"filename":"/resources/sounds/paper1.ogg","crunched":0,"start":84396781,"end":84402053,"audio":true},{"filename":"/resources/sounds/polychrome1.ogg","crunched":0,"start":84402053,"end":84432074,"audio":true},{"filename":"/resources/sounds/slice1.ogg","crunched":0,"start":84432074,"end":84440571,"audio":true},{"filename":"/resources/sounds/splash_buildup.ogg","crunched":0,"start":84440571,"end":84780130,"audio":true},{"filename":"/resources/sounds/tarot1.ogg","crunched":0,"start":84780130,"end":84789251,"audio":true},{"filename":"/resources/sounds/tarot2.ogg","crunched":0,"start":84789251,"end":84800073,"audio":true},{"filename":"/resources/sounds/timpani.ogg","crunched":0,"start":84800073,"end":84814264,"audio":true},{"filename":"/resources/sounds/voice1.ogg","crunched":0,"start":84814264,"end":84821348,"audio":true},{"filename":"/resources/sounds/voice10.ogg","crunched":0,"start":84821348,"end":84828439,"audio":true},{"filename":"/resources/sounds/voice11.ogg","crunched":0,"start":84828439,"end":84835428,"audio":true},{"filename":"/resources/sounds/voice2.ogg","crunched":0,"start":84835428,"end":84842448,"audio":true},{"filename":"/resources/sounds/voice3.ogg","crunched":0,"start":84842448,"end":84849547,"audio":true},{"filename":"/resources/sounds/voice4.ogg","crunched":0,"start":84849547,"end":84856910,"audio":true},{"filename":"/resources/sounds/voice5.ogg","crunched":0,"start":84856910,"end":84864105,"audio":true},{"filename":"/resources/sounds/voice6.ogg","crunched":0,"start":84864105,"end":84871224,"audio":true},{"filename":"/resources/sounds/voice7.ogg","crunched":0,"start":84871224,"end":84878285,"audio":true},{"filename":"/resources/sounds/voice8.ogg","crunched":0,"start":84878285,"end":84885449,"audio":true},{"filename":"/resources/sounds/voice9.ogg","crunched":0,"start":84885449,"end":84892615,"audio":true},{"filename":"/resources/sounds/whoosh.ogg","crunched":0,"start":84892615,"end":84902527,"audio":true},{"filename":"/resources/sounds/whoosh1.ogg","crunched":0,"start":84902527,"end":84915429,"audio":true},{"filename":"/resources/sounds/whoosh2.ogg","crunched":0,"start":84915429,"end":84928277,"audio":true},{"filename":"/resources/sounds/whoosh_long.ogg","crunched":0,"start":84928277,"end":85042458,"audio":true},{"filename":"/resources/sounds/win.ogg","crunched":0,"start":85042458,"end":85079024,"audio":true},{"filename":"/resources/textures/1x/8BitDeck.png","crunched":0,"start":85079024,"end":85140163,"audio":false},{"filename":"/resources/textures/1x/8BitDeck_opt2.png","crunched":0,"start":85140163,"end":85212698,"audio":false},{"filename":"/resources/textures/1x/BlindChips.png","crunched":0,"start":85212698,"end":85392573,"audio":false},{"filename":"/resources/textures/1x/Enhancers.png","crunched":0,"start":85392573,"end":85471924,"audio":false},{"filename":"/resources/textures/1x/Jokers.png","crunched":0,"start":85471924,"end":86137175,"audio":false},{"filename":"/resources/textures/1x/ShopSignAnimation.png","crunched":0,"start":86137175,"end":86151331,"audio":false},{"filename":"/resources/textures/1x/Tarots.png","crunched":0,"start":86151331,"end":86283003,"audio":false},{"filename":"/resources/textures/1x/Vouchers.png","crunched":0,"start":86283003,"end":86376747,"audio":false},{"filename":"/resources/textures/1x/balatro.png","crunched":0,"start":86376747,"end":86420285,"audio":false},{"filename":"/resources/textures/1x/balatro_alt.png","crunched":0,"start":86420285,"end":86455105,"audio":false},{"filename":"/resources/textures/1x/boosters.png","crunched":0,"start":86455105,"end":86654902,"audio":false},{"filename":"/resources/textures/1x/chips.png","crunched":0,"start":86654902,"end":86662141,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AC_1.png","crunched":0,"start":86662141,"end":86670969,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AC_2.png","crunched":0,"start":86670969,"end":86679795,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AU_1.png","crunched":0,"start":86679795,"end":86687154,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AU_2.png","crunched":0,"start":86687154,"end":86696292,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_BUG_1.png","crunched":0,"start":86696292,"end":86706624,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_BUG_2.png","crunched":0,"start":86706624,"end":86718189,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_C7_1.png","crunched":0,"start":86718189,"end":86727491,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_C7_2.png","crunched":0,"start":86727491,"end":86736769,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CL_1.png","crunched":0,"start":86736769,"end":86746089,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CL_2.png","crunched":0,"start":86746089,"end":86754877,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CR_1.png","crunched":0,"start":86754877,"end":86763611,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CR_2.png","crunched":0,"start":86763611,"end":86773020,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CYP_1.png","crunched":0,"start":86773020,"end":86781779,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CYP_2.png","crunched":0,"start":86781779,"end":86790556,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_D2_1.png","crunched":0,"start":86790556,"end":86799285,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_D2_2.png","crunched":0,"start":86799285,"end":86808069,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DBD_1.png","crunched":0,"start":86808069,"end":86817195,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DBD_2.png","crunched":0,"start":86817195,"end":86826567,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DS_1.png","crunched":0,"start":86826567,"end":86834462,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DS_2.png","crunched":0,"start":86834462,"end":86842382,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DTD_1.png","crunched":0,"start":86842382,"end":86850412,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DTD_2.png","crunched":0,"start":86850412,"end":86858544,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_EG_1.png","crunched":0,"start":86858544,"end":86864387,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_EG_2.png","crunched":0,"start":86864387,"end":86870477,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_FO_1.png","crunched":0,"start":86870477,"end":86879803,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_FO_2.png","crunched":0,"start":86879803,"end":86889444,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_PC_1.png","crunched":0,"start":86889444,"end":86897596,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_PC_2.png","crunched":0,"start":86897596,"end":86906068,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_R_1.png","crunched":0,"start":86906068,"end":86917435,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_R_2.png","crunched":0,"start":86917435,"end":86929421,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SK_1.png","crunched":0,"start":86929421,"end":86939886,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SK_2.png","crunched":0,"start":86939886,"end":86950233,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STP_1.png","crunched":0,"start":86950233,"end":86958838,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STP_2.png","crunched":0,"start":86958838,"end":86967447,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STS_1.png","crunched":0,"start":86967447,"end":86976906,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STS_2.png","crunched":0,"start":86976906,"end":86987077,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SV_1.png","crunched":0,"start":86987077,"end":86996691,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SV_2.png","crunched":0,"start":86996691,"end":87006938,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TBoI_1.png","crunched":0,"start":87006938,"end":87015016,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TBoI_2.png","crunched":0,"start":87015016,"end":87022755,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TW_1.png","crunched":0,"start":87022755,"end":87031964,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TW_2.png","crunched":0,"start":87031964,"end":87041049,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_VS_1.png","crunched":0,"start":87041049,"end":87048511,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_VS_2.png","crunched":0,"start":87048511,"end":87057663,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_WF_1.png","crunched":0,"start":87057663,"end":87066271,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_WF_2.png","crunched":0,"start":87066271,"end":87076419,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_XR_1.png","crunched":0,"start":87076419,"end":87086228,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_XR_2.png","crunched":0,"start":87086228,"end":87095968,"audio":false},{"filename":"/resources/textures/1x/gamepad_ui.png","crunched":0,"start":87095968,"end":87137085,"audio":false},{"filename":"/resources/textures/1x/icons.png","crunched":0,"start":87137085,"end":87150597,"audio":false},{"filename":"/resources/textures/1x/localthunk-logo.png","crunched":0,"start":87150597,"end":87308417,"audio":false},{"filename":"/resources/textures/1x/playstack-logo.png","crunched":0,"start":87308417,"end":87482204,"audio":false},{"filename":"/resources/textures/1x/stickers.png","crunched":0,"start":87482204,"end":87491679,"audio":false},{"filename":"/resources/textures/1x/tags.png","crunched":0,"start":87491679,"end":87502472,"audio":false},{"filename":"/resources/textures/1x/ui_assets.png","crunched":0,"start":87502472,"end":87504067,"audio":false},{"filename":"/resources/textures/1x/ui_assets_opt2.png","crunched":0,"start":87504067,"end":87505647,"audio":false},{"filename":"/resources/textures/2x/8BitDeck.png","crunched":0,"start":87505647,"end":87665785,"audio":false},{"filename":"/resources/textures/2x/8BitDeck_opt2.png","crunched":0,"start":87665785,"end":87835446,"audio":false},{"filename":"/resources/textures/2x/BlindChips.png","crunched":0,"start":87835446,"end":88338612,"audio":false},{"filename":"/resources/textures/2x/Enhancers.png","crunched":0,"start":88338612,"end":88485654,"audio":false},{"filename":"/resources/textures/2x/Jokers.png","crunched":0,"start":88485654,"end":89876768,"audio":false},{"filename":"/resources/textures/2x/ShopSignAnimation.png","crunched":0,"start":89876768,"end":89912587,"audio":false},{"filename":"/resources/textures/2x/Tarots.png","crunched":0,"start":89912587,"end":90197894,"audio":false},{"filename":"/resources/textures/2x/Vouchers.png","crunched":0,"start":90197894,"end":90413898,"audio":false},{"filename":"/resources/textures/2x/balatro.png","crunched":0,"start":90413898,"end":90491713,"audio":false},{"filename":"/resources/textures/2x/balatro_alt.png","crunched":0,"start":90491713,"end":90558619,"audio":false},{"filename":"/resources/textures/2x/boosters.png","crunched":0,"start":90558619,"end":90893818,"audio":false},{"filename":"/resources/textures/2x/chips.png","crunched":0,"start":90893818,"end":90907484,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AC_1.png","crunched":0,"start":90907484,"end":90924799,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AC_2.png","crunched":0,"start":90924799,"end":90942151,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AU_1.png","crunched":0,"start":90942151,"end":90957843,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AU_2.png","crunched":0,"start":90957843,"end":90975000,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_BUG_1.png","crunched":0,"start":90975000,"end":90993974,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_BUG_2.png","crunched":0,"start":90993974,"end":91014135,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_C7_1.png","crunched":0,"start":91014135,"end":91031584,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_C7_2.png","crunched":0,"start":91031584,"end":91049322,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CL_1.png","crunched":0,"start":91049322,"end":91067242,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CL_2.png","crunched":0,"start":91067242,"end":91084273,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CR_1.png","crunched":0,"start":91084273,"end":91101130,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CR_2.png","crunched":0,"start":91101130,"end":91118581,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CYP_1.png","crunched":0,"start":91118581,"end":91136487,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CYP_2.png","crunched":0,"start":91136487,"end":91154336,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_D2_1.png","crunched":0,"start":91154336,"end":91171240,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_D2_2.png","crunched":0,"start":91171240,"end":91188198,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DBD_1.png","crunched":0,"start":91188198,"end":91205799,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DBD_2.png","crunched":0,"start":91205799,"end":91223605,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DS_1.png","crunched":0,"start":91223605,"end":91240220,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DS_2.png","crunched":0,"start":91240220,"end":91256862,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DTD_1.png","crunched":0,"start":91256862,"end":91272477,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DTD_2.png","crunched":0,"start":91272477,"end":91288249,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_EG_1.png","crunched":0,"start":91288249,"end":91301740,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_EG_2.png","crunched":0,"start":91301740,"end":91315578,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_FO_1.png","crunched":0,"start":91315578,"end":91333477,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_FO_2.png","crunched":0,"start":91333477,"end":91351815,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_PC_1.png","crunched":0,"start":91351815,"end":91368835,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_PC_2.png","crunched":0,"start":91368835,"end":91385878,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_R_1.png","crunched":0,"start":91385878,"end":91406486,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_R_2.png","crunched":0,"start":91406486,"end":91428298,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SK_1.png","crunched":0,"start":91428298,"end":91447912,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SK_2.png","crunched":0,"start":91447912,"end":91466582,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STP_1.png","crunched":0,"start":91466582,"end":91483541,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STP_2.png","crunched":0,"start":91483541,"end":91500538,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STS_1.png","crunched":0,"start":91500538,"end":91518592,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STS_2.png","crunched":0,"start":91518592,"end":91537880,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SV_1.png","crunched":0,"start":91537880,"end":91555512,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SV_2.png","crunched":0,"start":91555512,"end":91573784,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TBoI_1.png","crunched":0,"start":91573784,"end":91590190,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TBoI_2.png","crunched":0,"start":91590190,"end":91606574,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TW_1.png","crunched":0,"start":91606574,"end":91623786,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TW_2.png","crunched":0,"start":91623786,"end":91640978,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_VS_1.png","crunched":0,"start":91640978,"end":91656517,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_VS_2.png","crunched":0,"start":91656517,"end":91673739,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_WF_1.png","crunched":0,"start":91673739,"end":91691274,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_WF_2.png","crunched":0,"start":91691274,"end":91710217,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_XR_1.png","crunched":0,"start":91710217,"end":91728855,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_XR_2.png","crunched":0,"start":91728855,"end":91746573,"audio":false},{"filename":"/resources/textures/2x/gamepad_ui.png","crunched":0,"start":91746573,"end":91864392,"audio":false},{"filename":"/resources/textures/2x/icons.png","crunched":0,"start":91864392,"end":91896665,"audio":false},{"filename":"/resources/textures/2x/localthunk-logo.png","crunched":0,"start":91896665,"end":92397415,"audio":false},{"filename":"/resources/textures/2x/playstack-logo.png","crunched":0,"start":92397415,"end":92855999,"audio":false},{"filename":"/resources/textures/2x/stickers.png","crunched":0,"start":92855999,"end":92883957,"audio":false},{"filename":"/resources/textures/2x/tags.png","crunched":0,"start":92883957,"end":92904430,"audio":false},{"filename":"/resources/textures/2x/ui_assets.png","crunched":0,"start":92904430,"end":92907865,"audio":false},{"filename":"/resources/textures/2x/ui_assets_opt2.png","crunched":0,"start":92907865,"end":92911300,"audio":false},{"filename":"/resources/textures/README.txt","crunched":0,"start":92911300,"end":92911729,"audio":false},{"filename":"/tag.lua","crunched":0,"start":92911729,"end":92936868,"audio":false},{"filename":"/version.jkr","crunched":0,"start":92936868,"end":92936903,"audio":false}]});
})();
