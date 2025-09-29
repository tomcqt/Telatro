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
  loadPackage({"package_uuid":"228b4a07-df0d-4bf3-b5dc-805043ca0934","remote_package_size":92936989,"files":[{"filename":"/back.lua","crunched":0,"start":0,"end":12555,"audio":false},{"filename":"/blind.lua","crunched":0,"start":12555,"end":40089,"audio":false},{"filename":"/card.lua","crunched":0,"start":40089,"end":282640,"audio":false},{"filename":"/card_character.lua","crunched":0,"start":282640,"end":287998,"audio":false},{"filename":"/cardarea.lua","crunched":0,"start":287998,"end":320080,"audio":false},{"filename":"/challenges.lua","crunched":0,"start":320080,"end":344012,"audio":false},{"filename":"/conf.lua","crunched":0,"start":344012,"end":344296,"audio":false},{"filename":"/engine/animatedsprite.lua","crunched":0,"start":344296,"end":347568,"audio":false},{"filename":"/engine/controller.lua","crunched":0,"start":347568,"end":408222,"audio":false},{"filename":"/engine/event.lua","crunched":0,"start":408222,"end":415256,"audio":false},{"filename":"/engine/http_manager.lua","crunched":0,"start":415256,"end":415926,"audio":false},{"filename":"/engine/moveable.lua","crunched":0,"start":415926,"end":436457,"audio":false},{"filename":"/engine/node.lua","crunched":0,"start":436457,"end":452174,"audio":false},{"filename":"/engine/object.lua","crunched":0,"start":452174,"end":452840,"audio":false},{"filename":"/engine/particles.lua","crunched":0,"start":452840,"end":459435,"audio":false},{"filename":"/engine/profile.lua","crunched":0,"start":459435,"end":464008,"audio":false},{"filename":"/engine/save_manager.lua","crunched":0,"start":464008,"end":467802,"audio":false},{"filename":"/engine/sound_manager.lua","crunched":0,"start":467802,"end":474730,"audio":false},{"filename":"/engine/sprite.lua","crunched":0,"start":474730,"end":482696,"audio":false},{"filename":"/engine/string_packer.lua","crunched":0,"start":482696,"end":485476,"audio":false},{"filename":"/engine/text.lua","crunched":0,"start":485476,"end":500432,"audio":false},{"filename":"/engine/ui.lua","crunched":0,"start":500432,"end":545729,"audio":false},{"filename":"/functions/UI_definitions.lua","crunched":0,"start":545729,"end":897972,"audio":false},{"filename":"/functions/button_callbacks.lua","crunched":0,"start":897972,"end":1015462,"audio":false},{"filename":"/functions/common_events.lua","crunched":0,"start":1015462,"end":1146616,"audio":false},{"filename":"/functions/misc_functions.lua","crunched":0,"start":1146616,"end":1220164,"audio":false},{"filename":"/functions/state_events.lua","crunched":0,"start":1220164,"end":1296320,"audio":false},{"filename":"/functions/test_functions.lua","crunched":0,"start":1296320,"end":1304469,"audio":false},{"filename":"/game.lua","crunched":0,"start":1304469,"end":1541841,"audio":false},{"filename":"/globals.lua","crunched":0,"start":1541841,"end":1558538,"audio":false},{"filename":"/localization/de.lua","crunched":0,"start":1558538,"end":1713219,"audio":false},{"filename":"/localization/en-us.lua","crunched":0,"start":1713219,"end":1860026,"audio":false},{"filename":"/localization/es_419.lua","crunched":0,"start":1860026,"end":2013588,"audio":false},{"filename":"/localization/es_ES.lua","crunched":0,"start":2013588,"end":2167258,"audio":false},{"filename":"/localization/fr.lua","crunched":0,"start":2167258,"end":2324808,"audio":false},{"filename":"/localization/id.lua","crunched":0,"start":2324808,"end":2476465,"audio":false},{"filename":"/localization/it.lua","crunched":0,"start":2476465,"end":2628331,"audio":false},{"filename":"/localization/ja.lua","crunched":0,"start":2628331,"end":2796728,"audio":false},{"filename":"/localization/ko.lua","crunched":0,"start":2796728,"end":2956801,"audio":false},{"filename":"/localization/nl.lua","crunched":0,"start":2956801,"end":3109572,"audio":false},{"filename":"/localization/pl.lua","crunched":0,"start":3109572,"end":3264458,"audio":false},{"filename":"/localization/pt_BR.lua","crunched":0,"start":3264458,"end":3417840,"audio":false},{"filename":"/localization/ru.lua","crunched":0,"start":3417840,"end":3599711,"audio":false},{"filename":"/localization/zh_CN.lua","crunched":0,"start":3599711,"end":3747118,"audio":false},{"filename":"/localization/zh_TW.lua","crunched":0,"start":3747118,"end":3894160,"audio":false},{"filename":"/main.lua","crunched":0,"start":3894160,"end":3906173,"audio":false},{"filename":"/resources/fonts/GoNotoCJKCore.ttf","crunched":0,"start":3906173,"end":22406145,"audio":false},{"filename":"/resources/fonts/GoNotoCurrent-Bold.ttf","crunched":0,"start":22406145,"end":36940189,"audio":false},{"filename":"/resources/fonts/NotoSans-Bold.ttf","crunched":0,"start":36940189,"end":37522793,"audio":false},{"filename":"/resources/fonts/NotoSansJP-Bold.ttf","crunched":0,"start":37522793,"end":43250621,"audio":false},{"filename":"/resources/fonts/NotoSansKR-Bold.ttf","crunched":0,"start":43250621,"end":49441445,"audio":false},{"filename":"/resources/fonts/NotoSansSC-Bold.ttf","crunched":0,"start":49441445,"end":59991561,"audio":false},{"filename":"/resources/fonts/NotoSansTC-Bold.ttf","crunched":0,"start":59991561,"end":67096873,"audio":false},{"filename":"/resources/fonts/m6x11plus.ttf","crunched":0,"start":67096873,"end":67131938,"audio":false},{"filename":"/resources/gamecontrollerdb.txt","crunched":0,"start":67131938,"end":67529762,"audio":false},{"filename":"/resources/shaders/CRT.fs","crunched":0,"start":67529762,"end":67537032,"audio":false},{"filename":"/resources/shaders/background.fs","crunched":0,"start":67537032,"end":67539552,"audio":false},{"filename":"/resources/shaders/booster.fs","crunched":0,"start":67539552,"end":67544875,"audio":false},{"filename":"/resources/shaders/debuff.fs","crunched":0,"start":67544875,"end":67550039,"audio":false},{"filename":"/resources/shaders/dissolve.fs","crunched":0,"start":67550039,"end":67554308,"audio":false},{"filename":"/resources/shaders/flame.fs","crunched":0,"start":67554308,"end":67557157,"audio":false},{"filename":"/resources/shaders/flash.fs","crunched":0,"start":67557157,"end":67558058,"audio":false},{"filename":"/resources/shaders/foil.fs","crunched":0,"start":67558058,"end":67563993,"audio":false},{"filename":"/resources/shaders/gold_seal.fs","crunched":0,"start":67563993,"end":67564794,"audio":false},{"filename":"/resources/shaders/holo.fs","crunched":0,"start":67564794,"end":67570801,"audio":false},{"filename":"/resources/shaders/hologram.fs","crunched":0,"start":67570801,"end":67576563,"audio":false},{"filename":"/resources/shaders/negative.fs","crunched":0,"start":67576563,"end":67581457,"audio":false},{"filename":"/resources/shaders/negative_shine.fs","crunched":0,"start":67581457,"end":67586367,"audio":false},{"filename":"/resources/shaders/played.fs","crunched":0,"start":67586367,"end":67591157,"audio":false},{"filename":"/resources/shaders/polychrome.fs","crunched":0,"start":67591157,"end":67596983,"audio":false},{"filename":"/resources/shaders/skew.fs","crunched":0,"start":67596983,"end":67597654,"audio":false},{"filename":"/resources/shaders/splash.fs","crunched":0,"start":67597654,"end":67600261,"audio":false},{"filename":"/resources/shaders/vortex.fs","crunched":0,"start":67600261,"end":67601072,"audio":false},{"filename":"/resources/shaders/voucher.fs","crunched":0,"start":67601072,"end":67605901,"audio":false},{"filename":"/resources/sounds/ambientFire1.ogg","crunched":0,"start":67605901,"end":68084232,"audio":true},{"filename":"/resources/sounds/ambientFire2.ogg","crunched":0,"start":68084232,"end":68592729,"audio":true},{"filename":"/resources/sounds/ambientFire3.ogg","crunched":0,"start":68592729,"end":69096286,"audio":true},{"filename":"/resources/sounds/ambientOrgan1.ogg","crunched":0,"start":69096286,"end":69477239,"audio":true},{"filename":"/resources/sounds/button.ogg","crunched":0,"start":69477239,"end":69485372,"audio":true},{"filename":"/resources/sounds/cancel.ogg","crunched":0,"start":69485372,"end":69495452,"audio":true},{"filename":"/resources/sounds/card1.ogg","crunched":0,"start":69495452,"end":69509390,"audio":true},{"filename":"/resources/sounds/card3.ogg","crunched":0,"start":69509390,"end":69521262,"audio":true},{"filename":"/resources/sounds/cardFan2.ogg","crunched":0,"start":69521262,"end":69537731,"audio":true},{"filename":"/resources/sounds/cardSlide1.ogg","crunched":0,"start":69537731,"end":69548659,"audio":true},{"filename":"/resources/sounds/cardSlide2.ogg","crunched":0,"start":69548659,"end":69558542,"audio":true},{"filename":"/resources/sounds/chips1.ogg","crunched":0,"start":69558542,"end":69567526,"audio":true},{"filename":"/resources/sounds/chips2.ogg","crunched":0,"start":69567526,"end":69579643,"audio":true},{"filename":"/resources/sounds/coin1.ogg","crunched":0,"start":69579643,"end":69590952,"audio":true},{"filename":"/resources/sounds/coin2.ogg","crunched":0,"start":69590952,"end":69600678,"audio":true},{"filename":"/resources/sounds/coin3.ogg","crunched":0,"start":69600678,"end":69612341,"audio":true},{"filename":"/resources/sounds/coin4.ogg","crunched":0,"start":69612341,"end":69622866,"audio":true},{"filename":"/resources/sounds/coin5.ogg","crunched":0,"start":69622866,"end":69635968,"audio":true},{"filename":"/resources/sounds/coin6.ogg","crunched":0,"start":69635968,"end":69654019,"audio":true},{"filename":"/resources/sounds/coin7.ogg","crunched":0,"start":69654019,"end":69665334,"audio":true},{"filename":"/resources/sounds/crumple1.ogg","crunched":0,"start":69665334,"end":69679518,"audio":true},{"filename":"/resources/sounds/crumple2.ogg","crunched":0,"start":69679518,"end":69693854,"audio":true},{"filename":"/resources/sounds/crumple3.ogg","crunched":0,"start":69693854,"end":69707138,"audio":true},{"filename":"/resources/sounds/crumple4.ogg","crunched":0,"start":69707138,"end":69720270,"audio":true},{"filename":"/resources/sounds/crumple5.ogg","crunched":0,"start":69720270,"end":69734076,"audio":true},{"filename":"/resources/sounds/crumpleLong1.ogg","crunched":0,"start":69734076,"end":69785214,"audio":true},{"filename":"/resources/sounds/crumpleLong2.ogg","crunched":0,"start":69785214,"end":69839956,"audio":true},{"filename":"/resources/sounds/explosion1.ogg","crunched":0,"start":69839956,"end":69888382,"audio":true},{"filename":"/resources/sounds/explosion_buildup1.ogg","crunched":0,"start":69888382,"end":69920233,"audio":true},{"filename":"/resources/sounds/explosion_release1.ogg","crunched":0,"start":69920233,"end":69952231,"audio":true},{"filename":"/resources/sounds/foil1.ogg","crunched":0,"start":69952231,"end":69960997,"audio":true},{"filename":"/resources/sounds/foil2.ogg","crunched":0,"start":69960997,"end":69970539,"audio":true},{"filename":"/resources/sounds/generic1.ogg","crunched":0,"start":69970539,"end":69977674,"audio":true},{"filename":"/resources/sounds/glass1.ogg","crunched":0,"start":69977674,"end":69994628,"audio":true},{"filename":"/resources/sounds/glass2.ogg","crunched":0,"start":69994628,"end":70011425,"audio":true},{"filename":"/resources/sounds/glass3.ogg","crunched":0,"start":70011425,"end":70027997,"audio":true},{"filename":"/resources/sounds/glass4.ogg","crunched":0,"start":70027997,"end":70045501,"audio":true},{"filename":"/resources/sounds/glass5.ogg","crunched":0,"start":70045501,"end":70062636,"audio":true},{"filename":"/resources/sounds/glass6.ogg","crunched":0,"start":70062636,"end":70080681,"audio":true},{"filename":"/resources/sounds/gold_seal.ogg","crunched":0,"start":70080681,"end":70093965,"audio":true},{"filename":"/resources/sounds/gong.ogg","crunched":0,"start":70093965,"end":70112110,"audio":true},{"filename":"/resources/sounds/highlight1.ogg","crunched":0,"start":70112110,"end":70119297,"audio":true},{"filename":"/resources/sounds/highlight2.ogg","crunched":0,"start":70119297,"end":70132681,"audio":true},{"filename":"/resources/sounds/holo1.ogg","crunched":0,"start":70132681,"end":70145236,"audio":true},{"filename":"/resources/sounds/introPad1.ogg","crunched":0,"start":70145236,"end":70479254,"audio":true},{"filename":"/resources/sounds/magic_crumple.ogg","crunched":0,"start":70479254,"end":70565383,"audio":true},{"filename":"/resources/sounds/magic_crumple2.ogg","crunched":0,"start":70565383,"end":70600713,"audio":true},{"filename":"/resources/sounds/magic_crumple3.ogg","crunched":0,"start":70600713,"end":70625143,"audio":true},{"filename":"/resources/sounds/multhit1.ogg","crunched":0,"start":70625143,"end":70637225,"audio":true},{"filename":"/resources/sounds/multhit2.ogg","crunched":0,"start":70637225,"end":70652177,"audio":true},{"filename":"/resources/sounds/music1.ogg","crunched":0,"start":70652177,"end":73590919,"audio":true},{"filename":"/resources/sounds/music2.ogg","crunched":0,"start":73590919,"end":76206188,"audio":true},{"filename":"/resources/sounds/music3.ogg","crunched":0,"start":76206188,"end":78717246,"audio":true},{"filename":"/resources/sounds/music4.ogg","crunched":0,"start":78717246,"end":81525643,"audio":true},{"filename":"/resources/sounds/music5.ogg","crunched":0,"start":81525643,"end":84371471,"audio":true},{"filename":"/resources/sounds/negative.ogg","crunched":0,"start":84371471,"end":84384669,"audio":true},{"filename":"/resources/sounds/other1.ogg","crunched":0,"start":84384669,"end":84396817,"audio":true},{"filename":"/resources/sounds/paper1.ogg","crunched":0,"start":84396817,"end":84402089,"audio":true},{"filename":"/resources/sounds/polychrome1.ogg","crunched":0,"start":84402089,"end":84432110,"audio":true},{"filename":"/resources/sounds/slice1.ogg","crunched":0,"start":84432110,"end":84440607,"audio":true},{"filename":"/resources/sounds/splash_buildup.ogg","crunched":0,"start":84440607,"end":84780166,"audio":true},{"filename":"/resources/sounds/tarot1.ogg","crunched":0,"start":84780166,"end":84789287,"audio":true},{"filename":"/resources/sounds/tarot2.ogg","crunched":0,"start":84789287,"end":84800109,"audio":true},{"filename":"/resources/sounds/timpani.ogg","crunched":0,"start":84800109,"end":84814300,"audio":true},{"filename":"/resources/sounds/voice1.ogg","crunched":0,"start":84814300,"end":84821384,"audio":true},{"filename":"/resources/sounds/voice10.ogg","crunched":0,"start":84821384,"end":84828475,"audio":true},{"filename":"/resources/sounds/voice11.ogg","crunched":0,"start":84828475,"end":84835464,"audio":true},{"filename":"/resources/sounds/voice2.ogg","crunched":0,"start":84835464,"end":84842484,"audio":true},{"filename":"/resources/sounds/voice3.ogg","crunched":0,"start":84842484,"end":84849583,"audio":true},{"filename":"/resources/sounds/voice4.ogg","crunched":0,"start":84849583,"end":84856946,"audio":true},{"filename":"/resources/sounds/voice5.ogg","crunched":0,"start":84856946,"end":84864141,"audio":true},{"filename":"/resources/sounds/voice6.ogg","crunched":0,"start":84864141,"end":84871260,"audio":true},{"filename":"/resources/sounds/voice7.ogg","crunched":0,"start":84871260,"end":84878321,"audio":true},{"filename":"/resources/sounds/voice8.ogg","crunched":0,"start":84878321,"end":84885485,"audio":true},{"filename":"/resources/sounds/voice9.ogg","crunched":0,"start":84885485,"end":84892651,"audio":true},{"filename":"/resources/sounds/whoosh.ogg","crunched":0,"start":84892651,"end":84902563,"audio":true},{"filename":"/resources/sounds/whoosh1.ogg","crunched":0,"start":84902563,"end":84915465,"audio":true},{"filename":"/resources/sounds/whoosh2.ogg","crunched":0,"start":84915465,"end":84928313,"audio":true},{"filename":"/resources/sounds/whoosh_long.ogg","crunched":0,"start":84928313,"end":85042494,"audio":true},{"filename":"/resources/sounds/win.ogg","crunched":0,"start":85042494,"end":85079060,"audio":true},{"filename":"/resources/textures/1x/8BitDeck.png","crunched":0,"start":85079060,"end":85140199,"audio":false},{"filename":"/resources/textures/1x/8BitDeck_opt2.png","crunched":0,"start":85140199,"end":85212734,"audio":false},{"filename":"/resources/textures/1x/BlindChips.png","crunched":0,"start":85212734,"end":85392609,"audio":false},{"filename":"/resources/textures/1x/Enhancers.png","crunched":0,"start":85392609,"end":85471960,"audio":false},{"filename":"/resources/textures/1x/Jokers.png","crunched":0,"start":85471960,"end":86137211,"audio":false},{"filename":"/resources/textures/1x/ShopSignAnimation.png","crunched":0,"start":86137211,"end":86151367,"audio":false},{"filename":"/resources/textures/1x/Tarots.png","crunched":0,"start":86151367,"end":86283039,"audio":false},{"filename":"/resources/textures/1x/Vouchers.png","crunched":0,"start":86283039,"end":86376783,"audio":false},{"filename":"/resources/textures/1x/balatro.png","crunched":0,"start":86376783,"end":86420321,"audio":false},{"filename":"/resources/textures/1x/balatro_alt.png","crunched":0,"start":86420321,"end":86455141,"audio":false},{"filename":"/resources/textures/1x/boosters.png","crunched":0,"start":86455141,"end":86654938,"audio":false},{"filename":"/resources/textures/1x/chips.png","crunched":0,"start":86654938,"end":86662177,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AC_1.png","crunched":0,"start":86662177,"end":86671005,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AC_2.png","crunched":0,"start":86671005,"end":86679831,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AU_1.png","crunched":0,"start":86679831,"end":86687190,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AU_2.png","crunched":0,"start":86687190,"end":86696328,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_BUG_1.png","crunched":0,"start":86696328,"end":86706660,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_BUG_2.png","crunched":0,"start":86706660,"end":86718225,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_C7_1.png","crunched":0,"start":86718225,"end":86727527,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_C7_2.png","crunched":0,"start":86727527,"end":86736805,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CL_1.png","crunched":0,"start":86736805,"end":86746125,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CL_2.png","crunched":0,"start":86746125,"end":86754913,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CR_1.png","crunched":0,"start":86754913,"end":86763647,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CR_2.png","crunched":0,"start":86763647,"end":86773056,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CYP_1.png","crunched":0,"start":86773056,"end":86781815,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CYP_2.png","crunched":0,"start":86781815,"end":86790592,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_D2_1.png","crunched":0,"start":86790592,"end":86799321,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_D2_2.png","crunched":0,"start":86799321,"end":86808105,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DBD_1.png","crunched":0,"start":86808105,"end":86817231,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DBD_2.png","crunched":0,"start":86817231,"end":86826603,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DS_1.png","crunched":0,"start":86826603,"end":86834498,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DS_2.png","crunched":0,"start":86834498,"end":86842418,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DTD_1.png","crunched":0,"start":86842418,"end":86850448,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DTD_2.png","crunched":0,"start":86850448,"end":86858580,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_EG_1.png","crunched":0,"start":86858580,"end":86864423,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_EG_2.png","crunched":0,"start":86864423,"end":86870513,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_FO_1.png","crunched":0,"start":86870513,"end":86879839,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_FO_2.png","crunched":0,"start":86879839,"end":86889480,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_PC_1.png","crunched":0,"start":86889480,"end":86897632,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_PC_2.png","crunched":0,"start":86897632,"end":86906104,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_R_1.png","crunched":0,"start":86906104,"end":86917471,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_R_2.png","crunched":0,"start":86917471,"end":86929457,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SK_1.png","crunched":0,"start":86929457,"end":86939922,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SK_2.png","crunched":0,"start":86939922,"end":86950269,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STP_1.png","crunched":0,"start":86950269,"end":86958874,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STP_2.png","crunched":0,"start":86958874,"end":86967483,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STS_1.png","crunched":0,"start":86967483,"end":86976942,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STS_2.png","crunched":0,"start":86976942,"end":86987113,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SV_1.png","crunched":0,"start":86987113,"end":86996727,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SV_2.png","crunched":0,"start":86996727,"end":87006974,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TBoI_1.png","crunched":0,"start":87006974,"end":87015052,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TBoI_2.png","crunched":0,"start":87015052,"end":87022791,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TW_1.png","crunched":0,"start":87022791,"end":87032000,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TW_2.png","crunched":0,"start":87032000,"end":87041085,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_VS_1.png","crunched":0,"start":87041085,"end":87048547,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_VS_2.png","crunched":0,"start":87048547,"end":87057699,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_WF_1.png","crunched":0,"start":87057699,"end":87066307,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_WF_2.png","crunched":0,"start":87066307,"end":87076455,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_XR_1.png","crunched":0,"start":87076455,"end":87086264,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_XR_2.png","crunched":0,"start":87086264,"end":87096004,"audio":false},{"filename":"/resources/textures/1x/gamepad_ui.png","crunched":0,"start":87096004,"end":87137121,"audio":false},{"filename":"/resources/textures/1x/icons.png","crunched":0,"start":87137121,"end":87150633,"audio":false},{"filename":"/resources/textures/1x/localthunk-logo.png","crunched":0,"start":87150633,"end":87308453,"audio":false},{"filename":"/resources/textures/1x/playstack-logo.png","crunched":0,"start":87308453,"end":87482240,"audio":false},{"filename":"/resources/textures/1x/stickers.png","crunched":0,"start":87482240,"end":87491715,"audio":false},{"filename":"/resources/textures/1x/tags.png","crunched":0,"start":87491715,"end":87502508,"audio":false},{"filename":"/resources/textures/1x/ui_assets.png","crunched":0,"start":87502508,"end":87504103,"audio":false},{"filename":"/resources/textures/1x/ui_assets_opt2.png","crunched":0,"start":87504103,"end":87505683,"audio":false},{"filename":"/resources/textures/2x/8BitDeck.png","crunched":0,"start":87505683,"end":87665821,"audio":false},{"filename":"/resources/textures/2x/8BitDeck_opt2.png","crunched":0,"start":87665821,"end":87835482,"audio":false},{"filename":"/resources/textures/2x/BlindChips.png","crunched":0,"start":87835482,"end":88338648,"audio":false},{"filename":"/resources/textures/2x/Enhancers.png","crunched":0,"start":88338648,"end":88485690,"audio":false},{"filename":"/resources/textures/2x/Jokers.png","crunched":0,"start":88485690,"end":89876804,"audio":false},{"filename":"/resources/textures/2x/ShopSignAnimation.png","crunched":0,"start":89876804,"end":89912623,"audio":false},{"filename":"/resources/textures/2x/Tarots.png","crunched":0,"start":89912623,"end":90197930,"audio":false},{"filename":"/resources/textures/2x/Vouchers.png","crunched":0,"start":90197930,"end":90413934,"audio":false},{"filename":"/resources/textures/2x/balatro.png","crunched":0,"start":90413934,"end":90491749,"audio":false},{"filename":"/resources/textures/2x/balatro_alt.png","crunched":0,"start":90491749,"end":90558655,"audio":false},{"filename":"/resources/textures/2x/boosters.png","crunched":0,"start":90558655,"end":90893854,"audio":false},{"filename":"/resources/textures/2x/chips.png","crunched":0,"start":90893854,"end":90907520,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AC_1.png","crunched":0,"start":90907520,"end":90924835,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AC_2.png","crunched":0,"start":90924835,"end":90942187,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AU_1.png","crunched":0,"start":90942187,"end":90957879,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AU_2.png","crunched":0,"start":90957879,"end":90975036,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_BUG_1.png","crunched":0,"start":90975036,"end":90994010,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_BUG_2.png","crunched":0,"start":90994010,"end":91014171,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_C7_1.png","crunched":0,"start":91014171,"end":91031620,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_C7_2.png","crunched":0,"start":91031620,"end":91049358,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CL_1.png","crunched":0,"start":91049358,"end":91067278,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CL_2.png","crunched":0,"start":91067278,"end":91084309,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CR_1.png","crunched":0,"start":91084309,"end":91101166,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CR_2.png","crunched":0,"start":91101166,"end":91118617,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CYP_1.png","crunched":0,"start":91118617,"end":91136523,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CYP_2.png","crunched":0,"start":91136523,"end":91154372,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_D2_1.png","crunched":0,"start":91154372,"end":91171276,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_D2_2.png","crunched":0,"start":91171276,"end":91188234,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DBD_1.png","crunched":0,"start":91188234,"end":91205835,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DBD_2.png","crunched":0,"start":91205835,"end":91223641,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DS_1.png","crunched":0,"start":91223641,"end":91240256,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DS_2.png","crunched":0,"start":91240256,"end":91256898,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DTD_1.png","crunched":0,"start":91256898,"end":91272513,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DTD_2.png","crunched":0,"start":91272513,"end":91288285,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_EG_1.png","crunched":0,"start":91288285,"end":91301776,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_EG_2.png","crunched":0,"start":91301776,"end":91315614,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_FO_1.png","crunched":0,"start":91315614,"end":91333513,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_FO_2.png","crunched":0,"start":91333513,"end":91351851,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_PC_1.png","crunched":0,"start":91351851,"end":91368871,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_PC_2.png","crunched":0,"start":91368871,"end":91385914,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_R_1.png","crunched":0,"start":91385914,"end":91406522,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_R_2.png","crunched":0,"start":91406522,"end":91428334,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SK_1.png","crunched":0,"start":91428334,"end":91447948,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SK_2.png","crunched":0,"start":91447948,"end":91466618,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STP_1.png","crunched":0,"start":91466618,"end":91483577,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STP_2.png","crunched":0,"start":91483577,"end":91500574,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STS_1.png","crunched":0,"start":91500574,"end":91518628,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STS_2.png","crunched":0,"start":91518628,"end":91537916,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SV_1.png","crunched":0,"start":91537916,"end":91555548,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SV_2.png","crunched":0,"start":91555548,"end":91573820,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TBoI_1.png","crunched":0,"start":91573820,"end":91590226,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TBoI_2.png","crunched":0,"start":91590226,"end":91606610,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TW_1.png","crunched":0,"start":91606610,"end":91623822,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TW_2.png","crunched":0,"start":91623822,"end":91641014,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_VS_1.png","crunched":0,"start":91641014,"end":91656553,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_VS_2.png","crunched":0,"start":91656553,"end":91673775,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_WF_1.png","crunched":0,"start":91673775,"end":91691310,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_WF_2.png","crunched":0,"start":91691310,"end":91710253,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_XR_1.png","crunched":0,"start":91710253,"end":91728891,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_XR_2.png","crunched":0,"start":91728891,"end":91746609,"audio":false},{"filename":"/resources/textures/2x/gamepad_ui.png","crunched":0,"start":91746609,"end":91864428,"audio":false},{"filename":"/resources/textures/2x/icons.png","crunched":0,"start":91864428,"end":91896701,"audio":false},{"filename":"/resources/textures/2x/localthunk-logo.png","crunched":0,"start":91896701,"end":92397451,"audio":false},{"filename":"/resources/textures/2x/playstack-logo.png","crunched":0,"start":92397451,"end":92856035,"audio":false},{"filename":"/resources/textures/2x/stickers.png","crunched":0,"start":92856035,"end":92883993,"audio":false},{"filename":"/resources/textures/2x/tags.png","crunched":0,"start":92883993,"end":92904466,"audio":false},{"filename":"/resources/textures/2x/ui_assets.png","crunched":0,"start":92904466,"end":92907901,"audio":false},{"filename":"/resources/textures/2x/ui_assets_opt2.png","crunched":0,"start":92907901,"end":92911336,"audio":false},{"filename":"/resources/textures/README.txt","crunched":0,"start":92911336,"end":92911765,"audio":false},{"filename":"/tag.lua","crunched":0,"start":92911765,"end":92936904,"audio":false},{"filename":"/version.jkr","crunched":0,"start":92936904,"end":92936989,"audio":false}]});
})();
