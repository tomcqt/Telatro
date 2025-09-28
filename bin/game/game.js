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
  loadPackage({"package_uuid":"3682968c-2013-4138-a99c-33d69882ee90","remote_package_size":92936638,"files":[{"filename":"/back.lua","crunched":0,"start":0,"end":12555,"audio":false},{"filename":"/blind.lua","crunched":0,"start":12555,"end":40089,"audio":false},{"filename":"/card.lua","crunched":0,"start":40089,"end":282640,"audio":false},{"filename":"/card_character.lua","crunched":0,"start":282640,"end":287998,"audio":false},{"filename":"/cardarea.lua","crunched":0,"start":287998,"end":320080,"audio":false},{"filename":"/challenges.lua","crunched":0,"start":320080,"end":344012,"audio":false},{"filename":"/conf.lua","crunched":0,"start":344012,"end":344232,"audio":false},{"filename":"/engine/animatedsprite.lua","crunched":0,"start":344232,"end":347504,"audio":false},{"filename":"/engine/controller.lua","crunched":0,"start":347504,"end":408158,"audio":false},{"filename":"/engine/event.lua","crunched":0,"start":408158,"end":415192,"audio":false},{"filename":"/engine/http_manager.lua","crunched":0,"start":415192,"end":415862,"audio":false},{"filename":"/engine/moveable.lua","crunched":0,"start":415862,"end":436393,"audio":false},{"filename":"/engine/node.lua","crunched":0,"start":436393,"end":452110,"audio":false},{"filename":"/engine/object.lua","crunched":0,"start":452110,"end":452776,"audio":false},{"filename":"/engine/particles.lua","crunched":0,"start":452776,"end":459371,"audio":false},{"filename":"/engine/profile.lua","crunched":0,"start":459371,"end":463944,"audio":false},{"filename":"/engine/save_manager.lua","crunched":0,"start":463944,"end":467738,"audio":false},{"filename":"/engine/sound_manager.lua","crunched":0,"start":467738,"end":474666,"audio":false},{"filename":"/engine/sprite.lua","crunched":0,"start":474666,"end":482632,"audio":false},{"filename":"/engine/string_packer.lua","crunched":0,"start":482632,"end":485412,"audio":false},{"filename":"/engine/text.lua","crunched":0,"start":485412,"end":500368,"audio":false},{"filename":"/engine/ui.lua","crunched":0,"start":500368,"end":545665,"audio":false},{"filename":"/functions/UI_definitions.lua","crunched":0,"start":545665,"end":897908,"audio":false},{"filename":"/functions/button_callbacks.lua","crunched":0,"start":897908,"end":1015398,"audio":false},{"filename":"/functions/common_events.lua","crunched":0,"start":1015398,"end":1146552,"audio":false},{"filename":"/functions/misc_functions.lua","crunched":0,"start":1146552,"end":1220100,"audio":false},{"filename":"/functions/state_events.lua","crunched":0,"start":1220100,"end":1296062,"audio":false},{"filename":"/functions/test_functions.lua","crunched":0,"start":1296062,"end":1304211,"audio":false},{"filename":"/game.lua","crunched":0,"start":1304211,"end":1541583,"audio":false},{"filename":"/globals.lua","crunched":0,"start":1541583,"end":1558281,"audio":false},{"filename":"/localization/de.lua","crunched":0,"start":1558281,"end":1712962,"audio":false},{"filename":"/localization/en-us.lua","crunched":0,"start":1712962,"end":1859725,"audio":false},{"filename":"/localization/es_419.lua","crunched":0,"start":1859725,"end":2013287,"audio":false},{"filename":"/localization/es_ES.lua","crunched":0,"start":2013287,"end":2166957,"audio":false},{"filename":"/localization/fr.lua","crunched":0,"start":2166957,"end":2324507,"audio":false},{"filename":"/localization/id.lua","crunched":0,"start":2324507,"end":2476164,"audio":false},{"filename":"/localization/it.lua","crunched":0,"start":2476164,"end":2628030,"audio":false},{"filename":"/localization/ja.lua","crunched":0,"start":2628030,"end":2796427,"audio":false},{"filename":"/localization/ko.lua","crunched":0,"start":2796427,"end":2956500,"audio":false},{"filename":"/localization/nl.lua","crunched":0,"start":2956500,"end":3109271,"audio":false},{"filename":"/localization/pl.lua","crunched":0,"start":3109271,"end":3264157,"audio":false},{"filename":"/localization/pt_BR.lua","crunched":0,"start":3264157,"end":3417539,"audio":false},{"filename":"/localization/ru.lua","crunched":0,"start":3417539,"end":3599410,"audio":false},{"filename":"/localization/zh_CN.lua","crunched":0,"start":3599410,"end":3746817,"audio":false},{"filename":"/localization/zh_TW.lua","crunched":0,"start":3746817,"end":3893859,"audio":false},{"filename":"/main.lua","crunched":0,"start":3893859,"end":3905872,"audio":false},{"filename":"/resources/fonts/GoNotoCJKCore.ttf","crunched":0,"start":3905872,"end":22405844,"audio":false},{"filename":"/resources/fonts/GoNotoCurrent-Bold.ttf","crunched":0,"start":22405844,"end":36939888,"audio":false},{"filename":"/resources/fonts/NotoSans-Bold.ttf","crunched":0,"start":36939888,"end":37522492,"audio":false},{"filename":"/resources/fonts/NotoSansJP-Bold.ttf","crunched":0,"start":37522492,"end":43250320,"audio":false},{"filename":"/resources/fonts/NotoSansKR-Bold.ttf","crunched":0,"start":43250320,"end":49441144,"audio":false},{"filename":"/resources/fonts/NotoSansSC-Bold.ttf","crunched":0,"start":49441144,"end":59991260,"audio":false},{"filename":"/resources/fonts/NotoSansTC-Bold.ttf","crunched":0,"start":59991260,"end":67096572,"audio":false},{"filename":"/resources/fonts/m6x11plus.ttf","crunched":0,"start":67096572,"end":67131637,"audio":false},{"filename":"/resources/gamecontrollerdb.txt","crunched":0,"start":67131637,"end":67529461,"audio":false},{"filename":"/resources/shaders/CRT.fs","crunched":0,"start":67529461,"end":67536731,"audio":false},{"filename":"/resources/shaders/background.fs","crunched":0,"start":67536731,"end":67539251,"audio":false},{"filename":"/resources/shaders/booster.fs","crunched":0,"start":67539251,"end":67544574,"audio":false},{"filename":"/resources/shaders/debuff.fs","crunched":0,"start":67544574,"end":67549738,"audio":false},{"filename":"/resources/shaders/dissolve.fs","crunched":0,"start":67549738,"end":67554007,"audio":false},{"filename":"/resources/shaders/flame.fs","crunched":0,"start":67554007,"end":67556856,"audio":false},{"filename":"/resources/shaders/flash.fs","crunched":0,"start":67556856,"end":67557757,"audio":false},{"filename":"/resources/shaders/foil.fs","crunched":0,"start":67557757,"end":67563692,"audio":false},{"filename":"/resources/shaders/gold_seal.fs","crunched":0,"start":67563692,"end":67564493,"audio":false},{"filename":"/resources/shaders/holo.fs","crunched":0,"start":67564493,"end":67570500,"audio":false},{"filename":"/resources/shaders/hologram.fs","crunched":0,"start":67570500,"end":67576262,"audio":false},{"filename":"/resources/shaders/negative.fs","crunched":0,"start":67576262,"end":67581156,"audio":false},{"filename":"/resources/shaders/negative_shine.fs","crunched":0,"start":67581156,"end":67586066,"audio":false},{"filename":"/resources/shaders/played.fs","crunched":0,"start":67586066,"end":67590856,"audio":false},{"filename":"/resources/shaders/polychrome.fs","crunched":0,"start":67590856,"end":67596682,"audio":false},{"filename":"/resources/shaders/skew.fs","crunched":0,"start":67596682,"end":67597353,"audio":false},{"filename":"/resources/shaders/splash.fs","crunched":0,"start":67597353,"end":67599960,"audio":false},{"filename":"/resources/shaders/vortex.fs","crunched":0,"start":67599960,"end":67600771,"audio":false},{"filename":"/resources/shaders/voucher.fs","crunched":0,"start":67600771,"end":67605600,"audio":false},{"filename":"/resources/sounds/ambientFire1.ogg","crunched":0,"start":67605600,"end":68083931,"audio":true},{"filename":"/resources/sounds/ambientFire2.ogg","crunched":0,"start":68083931,"end":68592428,"audio":true},{"filename":"/resources/sounds/ambientFire3.ogg","crunched":0,"start":68592428,"end":69095985,"audio":true},{"filename":"/resources/sounds/ambientOrgan1.ogg","crunched":0,"start":69095985,"end":69476938,"audio":true},{"filename":"/resources/sounds/button.ogg","crunched":0,"start":69476938,"end":69485071,"audio":true},{"filename":"/resources/sounds/cancel.ogg","crunched":0,"start":69485071,"end":69495151,"audio":true},{"filename":"/resources/sounds/card1.ogg","crunched":0,"start":69495151,"end":69509089,"audio":true},{"filename":"/resources/sounds/card3.ogg","crunched":0,"start":69509089,"end":69520961,"audio":true},{"filename":"/resources/sounds/cardFan2.ogg","crunched":0,"start":69520961,"end":69537430,"audio":true},{"filename":"/resources/sounds/cardSlide1.ogg","crunched":0,"start":69537430,"end":69548358,"audio":true},{"filename":"/resources/sounds/cardSlide2.ogg","crunched":0,"start":69548358,"end":69558241,"audio":true},{"filename":"/resources/sounds/chips1.ogg","crunched":0,"start":69558241,"end":69567225,"audio":true},{"filename":"/resources/sounds/chips2.ogg","crunched":0,"start":69567225,"end":69579342,"audio":true},{"filename":"/resources/sounds/coin1.ogg","crunched":0,"start":69579342,"end":69590651,"audio":true},{"filename":"/resources/sounds/coin2.ogg","crunched":0,"start":69590651,"end":69600377,"audio":true},{"filename":"/resources/sounds/coin3.ogg","crunched":0,"start":69600377,"end":69612040,"audio":true},{"filename":"/resources/sounds/coin4.ogg","crunched":0,"start":69612040,"end":69622565,"audio":true},{"filename":"/resources/sounds/coin5.ogg","crunched":0,"start":69622565,"end":69635667,"audio":true},{"filename":"/resources/sounds/coin6.ogg","crunched":0,"start":69635667,"end":69653718,"audio":true},{"filename":"/resources/sounds/coin7.ogg","crunched":0,"start":69653718,"end":69665033,"audio":true},{"filename":"/resources/sounds/crumple1.ogg","crunched":0,"start":69665033,"end":69679217,"audio":true},{"filename":"/resources/sounds/crumple2.ogg","crunched":0,"start":69679217,"end":69693553,"audio":true},{"filename":"/resources/sounds/crumple3.ogg","crunched":0,"start":69693553,"end":69706837,"audio":true},{"filename":"/resources/sounds/crumple4.ogg","crunched":0,"start":69706837,"end":69719969,"audio":true},{"filename":"/resources/sounds/crumple5.ogg","crunched":0,"start":69719969,"end":69733775,"audio":true},{"filename":"/resources/sounds/crumpleLong1.ogg","crunched":0,"start":69733775,"end":69784913,"audio":true},{"filename":"/resources/sounds/crumpleLong2.ogg","crunched":0,"start":69784913,"end":69839655,"audio":true},{"filename":"/resources/sounds/explosion1.ogg","crunched":0,"start":69839655,"end":69888081,"audio":true},{"filename":"/resources/sounds/explosion_buildup1.ogg","crunched":0,"start":69888081,"end":69919932,"audio":true},{"filename":"/resources/sounds/explosion_release1.ogg","crunched":0,"start":69919932,"end":69951930,"audio":true},{"filename":"/resources/sounds/foil1.ogg","crunched":0,"start":69951930,"end":69960696,"audio":true},{"filename":"/resources/sounds/foil2.ogg","crunched":0,"start":69960696,"end":69970238,"audio":true},{"filename":"/resources/sounds/generic1.ogg","crunched":0,"start":69970238,"end":69977373,"audio":true},{"filename":"/resources/sounds/glass1.ogg","crunched":0,"start":69977373,"end":69994327,"audio":true},{"filename":"/resources/sounds/glass2.ogg","crunched":0,"start":69994327,"end":70011124,"audio":true},{"filename":"/resources/sounds/glass3.ogg","crunched":0,"start":70011124,"end":70027696,"audio":true},{"filename":"/resources/sounds/glass4.ogg","crunched":0,"start":70027696,"end":70045200,"audio":true},{"filename":"/resources/sounds/glass5.ogg","crunched":0,"start":70045200,"end":70062335,"audio":true},{"filename":"/resources/sounds/glass6.ogg","crunched":0,"start":70062335,"end":70080380,"audio":true},{"filename":"/resources/sounds/gold_seal.ogg","crunched":0,"start":70080380,"end":70093664,"audio":true},{"filename":"/resources/sounds/gong.ogg","crunched":0,"start":70093664,"end":70111809,"audio":true},{"filename":"/resources/sounds/highlight1.ogg","crunched":0,"start":70111809,"end":70118996,"audio":true},{"filename":"/resources/sounds/highlight2.ogg","crunched":0,"start":70118996,"end":70132380,"audio":true},{"filename":"/resources/sounds/holo1.ogg","crunched":0,"start":70132380,"end":70144935,"audio":true},{"filename":"/resources/sounds/introPad1.ogg","crunched":0,"start":70144935,"end":70478953,"audio":true},{"filename":"/resources/sounds/magic_crumple.ogg","crunched":0,"start":70478953,"end":70565082,"audio":true},{"filename":"/resources/sounds/magic_crumple2.ogg","crunched":0,"start":70565082,"end":70600412,"audio":true},{"filename":"/resources/sounds/magic_crumple3.ogg","crunched":0,"start":70600412,"end":70624842,"audio":true},{"filename":"/resources/sounds/multhit1.ogg","crunched":0,"start":70624842,"end":70636924,"audio":true},{"filename":"/resources/sounds/multhit2.ogg","crunched":0,"start":70636924,"end":70651876,"audio":true},{"filename":"/resources/sounds/music1.ogg","crunched":0,"start":70651876,"end":73590618,"audio":true},{"filename":"/resources/sounds/music2.ogg","crunched":0,"start":73590618,"end":76205887,"audio":true},{"filename":"/resources/sounds/music3.ogg","crunched":0,"start":76205887,"end":78716945,"audio":true},{"filename":"/resources/sounds/music4.ogg","crunched":0,"start":78716945,"end":81525342,"audio":true},{"filename":"/resources/sounds/music5.ogg","crunched":0,"start":81525342,"end":84371170,"audio":true},{"filename":"/resources/sounds/negative.ogg","crunched":0,"start":84371170,"end":84384368,"audio":true},{"filename":"/resources/sounds/other1.ogg","crunched":0,"start":84384368,"end":84396516,"audio":true},{"filename":"/resources/sounds/paper1.ogg","crunched":0,"start":84396516,"end":84401788,"audio":true},{"filename":"/resources/sounds/polychrome1.ogg","crunched":0,"start":84401788,"end":84431809,"audio":true},{"filename":"/resources/sounds/slice1.ogg","crunched":0,"start":84431809,"end":84440306,"audio":true},{"filename":"/resources/sounds/splash_buildup.ogg","crunched":0,"start":84440306,"end":84779865,"audio":true},{"filename":"/resources/sounds/tarot1.ogg","crunched":0,"start":84779865,"end":84788986,"audio":true},{"filename":"/resources/sounds/tarot2.ogg","crunched":0,"start":84788986,"end":84799808,"audio":true},{"filename":"/resources/sounds/timpani.ogg","crunched":0,"start":84799808,"end":84813999,"audio":true},{"filename":"/resources/sounds/voice1.ogg","crunched":0,"start":84813999,"end":84821083,"audio":true},{"filename":"/resources/sounds/voice10.ogg","crunched":0,"start":84821083,"end":84828174,"audio":true},{"filename":"/resources/sounds/voice11.ogg","crunched":0,"start":84828174,"end":84835163,"audio":true},{"filename":"/resources/sounds/voice2.ogg","crunched":0,"start":84835163,"end":84842183,"audio":true},{"filename":"/resources/sounds/voice3.ogg","crunched":0,"start":84842183,"end":84849282,"audio":true},{"filename":"/resources/sounds/voice4.ogg","crunched":0,"start":84849282,"end":84856645,"audio":true},{"filename":"/resources/sounds/voice5.ogg","crunched":0,"start":84856645,"end":84863840,"audio":true},{"filename":"/resources/sounds/voice6.ogg","crunched":0,"start":84863840,"end":84870959,"audio":true},{"filename":"/resources/sounds/voice7.ogg","crunched":0,"start":84870959,"end":84878020,"audio":true},{"filename":"/resources/sounds/voice8.ogg","crunched":0,"start":84878020,"end":84885184,"audio":true},{"filename":"/resources/sounds/voice9.ogg","crunched":0,"start":84885184,"end":84892350,"audio":true},{"filename":"/resources/sounds/whoosh.ogg","crunched":0,"start":84892350,"end":84902262,"audio":true},{"filename":"/resources/sounds/whoosh1.ogg","crunched":0,"start":84902262,"end":84915164,"audio":true},{"filename":"/resources/sounds/whoosh2.ogg","crunched":0,"start":84915164,"end":84928012,"audio":true},{"filename":"/resources/sounds/whoosh_long.ogg","crunched":0,"start":84928012,"end":85042193,"audio":true},{"filename":"/resources/sounds/win.ogg","crunched":0,"start":85042193,"end":85078759,"audio":true},{"filename":"/resources/textures/1x/8BitDeck.png","crunched":0,"start":85078759,"end":85139898,"audio":false},{"filename":"/resources/textures/1x/8BitDeck_opt2.png","crunched":0,"start":85139898,"end":85212433,"audio":false},{"filename":"/resources/textures/1x/BlindChips.png","crunched":0,"start":85212433,"end":85392308,"audio":false},{"filename":"/resources/textures/1x/Enhancers.png","crunched":0,"start":85392308,"end":85471659,"audio":false},{"filename":"/resources/textures/1x/Jokers.png","crunched":0,"start":85471659,"end":86136910,"audio":false},{"filename":"/resources/textures/1x/ShopSignAnimation.png","crunched":0,"start":86136910,"end":86151066,"audio":false},{"filename":"/resources/textures/1x/Tarots.png","crunched":0,"start":86151066,"end":86282738,"audio":false},{"filename":"/resources/textures/1x/Vouchers.png","crunched":0,"start":86282738,"end":86376482,"audio":false},{"filename":"/resources/textures/1x/balatro.png","crunched":0,"start":86376482,"end":86420020,"audio":false},{"filename":"/resources/textures/1x/balatro_alt.png","crunched":0,"start":86420020,"end":86454840,"audio":false},{"filename":"/resources/textures/1x/boosters.png","crunched":0,"start":86454840,"end":86654637,"audio":false},{"filename":"/resources/textures/1x/chips.png","crunched":0,"start":86654637,"end":86661876,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AC_1.png","crunched":0,"start":86661876,"end":86670704,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AC_2.png","crunched":0,"start":86670704,"end":86679530,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AU_1.png","crunched":0,"start":86679530,"end":86686889,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AU_2.png","crunched":0,"start":86686889,"end":86696027,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_BUG_1.png","crunched":0,"start":86696027,"end":86706359,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_BUG_2.png","crunched":0,"start":86706359,"end":86717924,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_C7_1.png","crunched":0,"start":86717924,"end":86727226,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_C7_2.png","crunched":0,"start":86727226,"end":86736504,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CL_1.png","crunched":0,"start":86736504,"end":86745824,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CL_2.png","crunched":0,"start":86745824,"end":86754612,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CR_1.png","crunched":0,"start":86754612,"end":86763346,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CR_2.png","crunched":0,"start":86763346,"end":86772755,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CYP_1.png","crunched":0,"start":86772755,"end":86781514,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CYP_2.png","crunched":0,"start":86781514,"end":86790291,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_D2_1.png","crunched":0,"start":86790291,"end":86799020,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_D2_2.png","crunched":0,"start":86799020,"end":86807804,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DBD_1.png","crunched":0,"start":86807804,"end":86816930,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DBD_2.png","crunched":0,"start":86816930,"end":86826302,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DS_1.png","crunched":0,"start":86826302,"end":86834197,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DS_2.png","crunched":0,"start":86834197,"end":86842117,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DTD_1.png","crunched":0,"start":86842117,"end":86850147,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DTD_2.png","crunched":0,"start":86850147,"end":86858279,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_EG_1.png","crunched":0,"start":86858279,"end":86864122,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_EG_2.png","crunched":0,"start":86864122,"end":86870212,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_FO_1.png","crunched":0,"start":86870212,"end":86879538,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_FO_2.png","crunched":0,"start":86879538,"end":86889179,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_PC_1.png","crunched":0,"start":86889179,"end":86897331,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_PC_2.png","crunched":0,"start":86897331,"end":86905803,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_R_1.png","crunched":0,"start":86905803,"end":86917170,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_R_2.png","crunched":0,"start":86917170,"end":86929156,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SK_1.png","crunched":0,"start":86929156,"end":86939621,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SK_2.png","crunched":0,"start":86939621,"end":86949968,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STP_1.png","crunched":0,"start":86949968,"end":86958573,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STP_2.png","crunched":0,"start":86958573,"end":86967182,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STS_1.png","crunched":0,"start":86967182,"end":86976641,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STS_2.png","crunched":0,"start":86976641,"end":86986812,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SV_1.png","crunched":0,"start":86986812,"end":86996426,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SV_2.png","crunched":0,"start":86996426,"end":87006673,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TBoI_1.png","crunched":0,"start":87006673,"end":87014751,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TBoI_2.png","crunched":0,"start":87014751,"end":87022490,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TW_1.png","crunched":0,"start":87022490,"end":87031699,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TW_2.png","crunched":0,"start":87031699,"end":87040784,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_VS_1.png","crunched":0,"start":87040784,"end":87048246,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_VS_2.png","crunched":0,"start":87048246,"end":87057398,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_WF_1.png","crunched":0,"start":87057398,"end":87066006,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_WF_2.png","crunched":0,"start":87066006,"end":87076154,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_XR_1.png","crunched":0,"start":87076154,"end":87085963,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_XR_2.png","crunched":0,"start":87085963,"end":87095703,"audio":false},{"filename":"/resources/textures/1x/gamepad_ui.png","crunched":0,"start":87095703,"end":87136820,"audio":false},{"filename":"/resources/textures/1x/icons.png","crunched":0,"start":87136820,"end":87150332,"audio":false},{"filename":"/resources/textures/1x/localthunk-logo.png","crunched":0,"start":87150332,"end":87308152,"audio":false},{"filename":"/resources/textures/1x/playstack-logo.png","crunched":0,"start":87308152,"end":87481939,"audio":false},{"filename":"/resources/textures/1x/stickers.png","crunched":0,"start":87481939,"end":87491414,"audio":false},{"filename":"/resources/textures/1x/tags.png","crunched":0,"start":87491414,"end":87502207,"audio":false},{"filename":"/resources/textures/1x/ui_assets.png","crunched":0,"start":87502207,"end":87503802,"audio":false},{"filename":"/resources/textures/1x/ui_assets_opt2.png","crunched":0,"start":87503802,"end":87505382,"audio":false},{"filename":"/resources/textures/2x/8BitDeck.png","crunched":0,"start":87505382,"end":87665520,"audio":false},{"filename":"/resources/textures/2x/8BitDeck_opt2.png","crunched":0,"start":87665520,"end":87835181,"audio":false},{"filename":"/resources/textures/2x/BlindChips.png","crunched":0,"start":87835181,"end":88338347,"audio":false},{"filename":"/resources/textures/2x/Enhancers.png","crunched":0,"start":88338347,"end":88485389,"audio":false},{"filename":"/resources/textures/2x/Jokers.png","crunched":0,"start":88485389,"end":89876503,"audio":false},{"filename":"/resources/textures/2x/ShopSignAnimation.png","crunched":0,"start":89876503,"end":89912322,"audio":false},{"filename":"/resources/textures/2x/Tarots.png","crunched":0,"start":89912322,"end":90197629,"audio":false},{"filename":"/resources/textures/2x/Vouchers.png","crunched":0,"start":90197629,"end":90413633,"audio":false},{"filename":"/resources/textures/2x/balatro.png","crunched":0,"start":90413633,"end":90491448,"audio":false},{"filename":"/resources/textures/2x/balatro_alt.png","crunched":0,"start":90491448,"end":90558354,"audio":false},{"filename":"/resources/textures/2x/boosters.png","crunched":0,"start":90558354,"end":90893553,"audio":false},{"filename":"/resources/textures/2x/chips.png","crunched":0,"start":90893553,"end":90907219,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AC_1.png","crunched":0,"start":90907219,"end":90924534,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AC_2.png","crunched":0,"start":90924534,"end":90941886,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AU_1.png","crunched":0,"start":90941886,"end":90957578,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AU_2.png","crunched":0,"start":90957578,"end":90974735,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_BUG_1.png","crunched":0,"start":90974735,"end":90993709,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_BUG_2.png","crunched":0,"start":90993709,"end":91013870,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_C7_1.png","crunched":0,"start":91013870,"end":91031319,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_C7_2.png","crunched":0,"start":91031319,"end":91049057,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CL_1.png","crunched":0,"start":91049057,"end":91066977,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CL_2.png","crunched":0,"start":91066977,"end":91084008,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CR_1.png","crunched":0,"start":91084008,"end":91100865,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CR_2.png","crunched":0,"start":91100865,"end":91118316,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CYP_1.png","crunched":0,"start":91118316,"end":91136222,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CYP_2.png","crunched":0,"start":91136222,"end":91154071,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_D2_1.png","crunched":0,"start":91154071,"end":91170975,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_D2_2.png","crunched":0,"start":91170975,"end":91187933,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DBD_1.png","crunched":0,"start":91187933,"end":91205534,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DBD_2.png","crunched":0,"start":91205534,"end":91223340,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DS_1.png","crunched":0,"start":91223340,"end":91239955,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DS_2.png","crunched":0,"start":91239955,"end":91256597,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DTD_1.png","crunched":0,"start":91256597,"end":91272212,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DTD_2.png","crunched":0,"start":91272212,"end":91287984,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_EG_1.png","crunched":0,"start":91287984,"end":91301475,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_EG_2.png","crunched":0,"start":91301475,"end":91315313,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_FO_1.png","crunched":0,"start":91315313,"end":91333212,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_FO_2.png","crunched":0,"start":91333212,"end":91351550,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_PC_1.png","crunched":0,"start":91351550,"end":91368570,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_PC_2.png","crunched":0,"start":91368570,"end":91385613,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_R_1.png","crunched":0,"start":91385613,"end":91406221,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_R_2.png","crunched":0,"start":91406221,"end":91428033,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SK_1.png","crunched":0,"start":91428033,"end":91447647,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SK_2.png","crunched":0,"start":91447647,"end":91466317,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STP_1.png","crunched":0,"start":91466317,"end":91483276,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STP_2.png","crunched":0,"start":91483276,"end":91500273,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STS_1.png","crunched":0,"start":91500273,"end":91518327,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STS_2.png","crunched":0,"start":91518327,"end":91537615,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SV_1.png","crunched":0,"start":91537615,"end":91555247,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SV_2.png","crunched":0,"start":91555247,"end":91573519,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TBoI_1.png","crunched":0,"start":91573519,"end":91589925,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TBoI_2.png","crunched":0,"start":91589925,"end":91606309,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TW_1.png","crunched":0,"start":91606309,"end":91623521,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TW_2.png","crunched":0,"start":91623521,"end":91640713,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_VS_1.png","crunched":0,"start":91640713,"end":91656252,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_VS_2.png","crunched":0,"start":91656252,"end":91673474,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_WF_1.png","crunched":0,"start":91673474,"end":91691009,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_WF_2.png","crunched":0,"start":91691009,"end":91709952,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_XR_1.png","crunched":0,"start":91709952,"end":91728590,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_XR_2.png","crunched":0,"start":91728590,"end":91746308,"audio":false},{"filename":"/resources/textures/2x/gamepad_ui.png","crunched":0,"start":91746308,"end":91864127,"audio":false},{"filename":"/resources/textures/2x/icons.png","crunched":0,"start":91864127,"end":91896400,"audio":false},{"filename":"/resources/textures/2x/localthunk-logo.png","crunched":0,"start":91896400,"end":92397150,"audio":false},{"filename":"/resources/textures/2x/playstack-logo.png","crunched":0,"start":92397150,"end":92855734,"audio":false},{"filename":"/resources/textures/2x/stickers.png","crunched":0,"start":92855734,"end":92883692,"audio":false},{"filename":"/resources/textures/2x/tags.png","crunched":0,"start":92883692,"end":92904165,"audio":false},{"filename":"/resources/textures/2x/ui_assets.png","crunched":0,"start":92904165,"end":92907600,"audio":false},{"filename":"/resources/textures/2x/ui_assets_opt2.png","crunched":0,"start":92907600,"end":92911035,"audio":false},{"filename":"/resources/textures/README.txt","crunched":0,"start":92911035,"end":92911464,"audio":false},{"filename":"/tag.lua","crunched":0,"start":92911464,"end":92936603,"audio":false},{"filename":"/version.jkr","crunched":0,"start":92936603,"end":92936638,"audio":false}]});
})();
