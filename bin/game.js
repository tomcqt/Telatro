
var Module;

if (typeof Module === 'undefined') Module = eval('(function() { try { return Module || {} } catch(e) { return {} } })()');

if (!Module.expectedDataFileDownloads) {
  Module.expectedDataFileDownloads = 0;
  Module.finishedDataFileDownloads = 0;
}
Module.expectedDataFileDownloads++;
(function() {
 var loadPackage = function(metadata) {

  var PACKAGE_PATH;
  if (typeof window === 'object') {
    PACKAGE_PATH = window['encodeURIComponent'](window.location.pathname.toString().substring(0, window.location.pathname.toString().lastIndexOf('/')) + '/');
  } else if (typeof location !== 'undefined') {
      // worker
      PACKAGE_PATH = encodeURIComponent(location.pathname.toString().substring(0, location.pathname.toString().lastIndexOf('/')) + '/');
    } else {
      throw 'using preloaded data can only be done on a web page or in a web worker';
    }
    var PACKAGE_NAME = 'game.data';
    var REMOTE_PACKAGE_BASE = 'game.data';
    if (typeof Module['locateFilePackage'] === 'function' && !Module['locateFile']) {
      Module['locateFile'] = Module['locateFilePackage'];
      Module.printErr('warning: you defined Module.locateFilePackage, that has been renamed to Module.locateFile (using your locateFilePackage for now)');
    }
    var REMOTE_PACKAGE_NAME = typeof Module['locateFile'] === 'function' ?
    Module['locateFile'](REMOTE_PACKAGE_BASE) :
    ((Module['filePackagePrefixURL'] || '') + REMOTE_PACKAGE_BASE);

    var REMOTE_PACKAGE_SIZE = metadata.remote_package_size;
    var PACKAGE_UUID = metadata.package_uuid;

    function fetchRemotePackage(packageName, packageSize, callback, errback) {
      var xhr = new XMLHttpRequest();
      xhr.open('GET', packageName, true);
      xhr.responseType = 'arraybuffer';
      xhr.onprogress = function(event) {
        var url = packageName;
        var size = packageSize;
        if (event.total) size = event.total;
        if (event.loaded) {
          if (!xhr.addedTotal) {
            xhr.addedTotal = true;
            if (!Module.dataFileDownloads) Module.dataFileDownloads = {};
            Module.dataFileDownloads[url] = {
              loaded: event.loaded,
              total: size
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
          total = Math.ceil(total * Module.expectedDataFileDownloads/num);
          if (Module['setStatus']) Module['setStatus']('Downloading data... (' + loaded + '/' + total + ')');
        } else if (!Module.dataFileDownloads) {
          if (Module['setStatus']) Module['setStatus']('Downloading data...');
        }
      };
      xhr.onerror = function(event) {
        throw new Error("NetworkError for: " + packageName);
      }
      xhr.onload = function(event) {
        if (xhr.status == 200 || xhr.status == 304 || xhr.status == 206 || (xhr.status == 0 && xhr.response)) { // file URLs can return 0
          var packageData = xhr.response;
          callback(packageData);
        } else {
          throw new Error(xhr.statusText + " : " + xhr.responseURL);
        }
      };
      xhr.send(null);
    };

    function handleError(error) {
      console.error('package error:', error);
    };

    function runWithFS() {

      function assert(check, msg) {
        if (!check) throw msg + new Error().stack;
      }
      Module['FS_createPath']('/', 'engine', true, true);
      Module['FS_createPath']('/', 'functions', true, true);
      Module['FS_createPath']('/', 'localization', true, true);
      Module['FS_createPath']('/', 'resources', true, true);
      Module['FS_createPath']('/resources', 'fonts', true, true);
      Module['FS_createPath']('/resources', 'shaders', true, true);
      Module['FS_createPath']('/resources', 'sounds', true, true);
      Module['FS_createPath']('/resources', 'textures', true, true);
      Module['FS_createPath']('/resources/textures', '1x', true, true);
      Module['FS_createPath']('/resources/textures/1x', 'collabs', true, true);
      Module['FS_createPath']('/resources/textures', '2x', true, true);
      Module['FS_createPath']('/resources/textures/2x', 'collabs', true, true);

      function DataRequest(start, end, crunched, audio) {
        this.start = start;
        this.end = end;
        this.crunched = crunched;
        this.audio = audio;
      }
      DataRequest.prototype = {
        requests: {},
        open: function(mode, name) {
          this.name = name;
          this.requests[name] = this;
          Module['addRunDependency']('fp ' + this.name);
        },
        send: function() {},
        onload: function() {
          var byteArray = this.byteArray.subarray(this.start, this.end);

          this.finish(byteArray);

        },
        finish: function(byteArray) {
          var that = this;

        Module['FS_createDataFile'](this.name, null, byteArray, true, true, true); // canOwn this data in the filesystem, it is a slide into the heap that will never change
        Module['removeRunDependency']('fp ' + that.name);

        this.requests[this.name] = null;
      }
    };

    var files = metadata.files;
    for (i = 0; i < files.length; ++i) {
      new DataRequest(files[i].start, files[i].end, files[i].crunched, files[i].audio).open('GET', files[i].filename);
    }


    var indexedDB = window.indexedDB || window.mozIndexedDB || window.webkitIndexedDB || window.msIndexedDB;
    var IDB_RO = "readonly";
    var IDB_RW = "readwrite";
    var DB_NAME = "EM_PRELOAD_CACHE";
    var DB_VERSION = 1;
    var METADATA_STORE_NAME = 'METADATA';
    var PACKAGE_STORE_NAME = 'PACKAGES';
    function openDatabase(callback, errback) {
      try {
        var openRequest = indexedDB.open(DB_NAME, DB_VERSION);
      } catch (e) {
        return errback(e);
      }
      openRequest.onupgradeneeded = function(event) {
        var db = event.target.result;

        if(db.objectStoreNames.contains(PACKAGE_STORE_NAME)) {
          db.deleteObjectStore(PACKAGE_STORE_NAME);
        }
        var packages = db.createObjectStore(PACKAGE_STORE_NAME);

        if(db.objectStoreNames.contains(METADATA_STORE_NAME)) {
          db.deleteObjectStore(METADATA_STORE_NAME);
        }
        var metadata = db.createObjectStore(METADATA_STORE_NAME);
      };
      openRequest.onsuccess = function(event) {
        var db = event.target.result;
        callback(db);
      };
      openRequest.onerror = function(error) {
        errback(error);
      };
    };

    /* Check if there's a cached package, and if so whether it's the latest available */
    function checkCachedPackage(db, packageName, callback, errback) {
      var transaction = db.transaction([METADATA_STORE_NAME], IDB_RO);
      var metadata = transaction.objectStore(METADATA_STORE_NAME);

      var getRequest = metadata.get("metadata/" + packageName);
      getRequest.onsuccess = function(event) {
        var result = event.target.result;
        if (!result) {
          return callback(false);
        } else {
          return callback(PACKAGE_UUID === result.uuid);
        }
      };
      getRequest.onerror = function(error) {
        errback(error);
      };
    };

    function fetchCachedPackage(db, packageName, callback, errback) {
      var transaction = db.transaction([PACKAGE_STORE_NAME], IDB_RO);
      var packages = transaction.objectStore(PACKAGE_STORE_NAME);

      var getRequest = packages.get("package/" + packageName);
      getRequest.onsuccess = function(event) {
        var result = event.target.result;
        callback(result);
      };
      getRequest.onerror = function(error) {
        errback(error);
      };
    };

    function cacheRemotePackage(db, packageName, packageData, packageMeta, callback, errback) {
      var transaction_packages = db.transaction([PACKAGE_STORE_NAME], IDB_RW);
      var packages = transaction_packages.objectStore(PACKAGE_STORE_NAME);

      var putPackageRequest = packages.put(packageData, "package/" + packageName);
      putPackageRequest.onsuccess = function(event) {
        var transaction_metadata = db.transaction([METADATA_STORE_NAME], IDB_RW);
        var metadata = transaction_metadata.objectStore(METADATA_STORE_NAME);
        var putMetadataRequest = metadata.put(packageMeta, "metadata/" + packageName);
        putMetadataRequest.onsuccess = function(event) {
          callback(packageData);
        };
        putMetadataRequest.onerror = function(error) {
          errback(error);
        };
      };
      putPackageRequest.onerror = function(error) {
        errback(error);
      };
    };

    function processPackageData(arrayBuffer) {
      Module.finishedDataFileDownloads++;
      assert(arrayBuffer, 'Loading data file failed.');
      assert(arrayBuffer instanceof ArrayBuffer, 'bad input to processPackageData');
      var byteArray = new Uint8Array(arrayBuffer);
      var curr;

        // copy the entire loaded file into a spot in the heap. Files will refer to slices in that. They cannot be freed though
        // (we may be allocating before malloc is ready, during startup).
        if (Module['SPLIT_MEMORY']) Module.printErr('warning: you should run the file packager with --no-heap-copy when SPLIT_MEMORY is used, otherwise copying into the heap may fail due to the splitting');
        var ptr = Module['getMemory'](byteArray.length);
        Module['HEAPU8'].set(byteArray, ptr);
        DataRequest.prototype.byteArray = Module['HEAPU8'].subarray(ptr, ptr+byteArray.length);

        var files = metadata.files;
        for (i = 0; i < files.length; ++i) {
          DataRequest.prototype.requests[files[i].filename].onload();
        }
        Module['removeRunDependency']('datafile_game.data');

      };
      Module['addRunDependency']('datafile_game.data');

      if (!Module.preloadResults) Module.preloadResults = {};

      function preloadFallback(error) {
        console.error(error);
        console.error('falling back to default preload behavior');
        fetchRemotePackage(REMOTE_PACKAGE_NAME, REMOTE_PACKAGE_SIZE, processPackageData, handleError);
      };

      openDatabase(
        function(db) {
          checkCachedPackage(db, PACKAGE_PATH + PACKAGE_NAME,
            function(useCached) {
              Module.preloadResults[PACKAGE_NAME] = {fromCache: useCached};
              if (useCached) {
                console.info('loading ' + PACKAGE_NAME + ' from cache');
                fetchCachedPackage(db, PACKAGE_PATH + PACKAGE_NAME, processPackageData, preloadFallback);
              } else {
                console.info('loading ' + PACKAGE_NAME + ' from remote');
                fetchRemotePackage(REMOTE_PACKAGE_NAME, REMOTE_PACKAGE_SIZE,
                  function(packageData) {
                    cacheRemotePackage(db, PACKAGE_PATH + PACKAGE_NAME, packageData, {uuid:PACKAGE_UUID}, processPackageData,
                      function(error) {
                        console.error(error);
                        processPackageData(packageData);
                      });
                  }
                  , preloadFallback);
              }
            }
            , preloadFallback);
        }
        , preloadFallback);

      if (Module['setStatus']) Module['setStatus']('Downloading...');

    }
    if (Module['calledRun']) {
      runWithFS();
    } else {
      if (!Module['preRun']) Module['preRun'] = [];
      Module["preRun"].push(runWithFS); // FS is not initialized yet, wait for it
    }

  }
  loadPackage({"package_uuid":"13a9467d-0e84-45c0-a916-d4d6bc744843","remote_package_size":92935437,"files":[{"filename":"/back.lua","crunched":0,"start":0,"end":12555,"audio":false},{"filename":"/blind.lua","crunched":0,"start":12555,"end":40089,"audio":false},{"filename":"/card.lua","crunched":0,"start":40089,"end":282640,"audio":false},{"filename":"/card_character.lua","crunched":0,"start":282640,"end":287998,"audio":false},{"filename":"/cardarea.lua","crunched":0,"start":287998,"end":320080,"audio":false},{"filename":"/challenges.lua","crunched":0,"start":320080,"end":344012,"audio":false},{"filename":"/conf.lua","crunched":0,"start":344012,"end":344222,"audio":false},{"filename":"/engine/animatedsprite.lua","crunched":0,"start":344222,"end":347494,"audio":false},{"filename":"/engine/controller.lua","crunched":0,"start":347494,"end":408148,"audio":false},{"filename":"/engine/event.lua","crunched":0,"start":408148,"end":415182,"audio":false},{"filename":"/engine/http_manager.lua","crunched":0,"start":415182,"end":415852,"audio":false},{"filename":"/engine/moveable.lua","crunched":0,"start":415852,"end":436383,"audio":false},{"filename":"/engine/node.lua","crunched":0,"start":436383,"end":452100,"audio":false},{"filename":"/engine/object.lua","crunched":0,"start":452100,"end":452766,"audio":false},{"filename":"/engine/particles.lua","crunched":0,"start":452766,"end":459361,"audio":false},{"filename":"/engine/profile.lua","crunched":0,"start":459361,"end":463934,"audio":false},{"filename":"/engine/save_manager.lua","crunched":0,"start":463934,"end":467728,"audio":false},{"filename":"/engine/sound_manager.lua","crunched":0,"start":467728,"end":474517,"audio":false},{"filename":"/engine/sprite.lua","crunched":0,"start":474517,"end":482483,"audio":false},{"filename":"/engine/string_packer.lua","crunched":0,"start":482483,"end":485263,"audio":false},{"filename":"/engine/text.lua","crunched":0,"start":485263,"end":500219,"audio":false},{"filename":"/engine/ui.lua","crunched":0,"start":500219,"end":545516,"audio":false},{"filename":"/functions/UI_definitions.lua","crunched":0,"start":545516,"end":897759,"audio":false},{"filename":"/functions/button_callbacks.lua","crunched":0,"start":897759,"end":1015254,"audio":false},{"filename":"/functions/common_events.lua","crunched":0,"start":1015254,"end":1145912,"audio":false},{"filename":"/functions/misc_functions.lua","crunched":0,"start":1145912,"end":1219385,"audio":false},{"filename":"/functions/state_events.lua","crunched":0,"start":1219385,"end":1295347,"audio":false},{"filename":"/functions/test_functions.lua","crunched":0,"start":1295347,"end":1303496,"audio":false},{"filename":"/game.lua","crunched":0,"start":1303496,"end":1540485,"audio":false},{"filename":"/globals.lua","crunched":0,"start":1540485,"end":1557186,"audio":false},{"filename":"/localization/de.lua","crunched":0,"start":1557186,"end":1711867,"audio":false},{"filename":"/localization/en-us.lua","crunched":0,"start":1711867,"end":1858553,"audio":false},{"filename":"/localization/es_419.lua","crunched":0,"start":1858553,"end":2012115,"audio":false},{"filename":"/localization/es_ES.lua","crunched":0,"start":2012115,"end":2165785,"audio":false},{"filename":"/localization/fr.lua","crunched":0,"start":2165785,"end":2323335,"audio":false},{"filename":"/localization/id.lua","crunched":0,"start":2323335,"end":2474992,"audio":false},{"filename":"/localization/it.lua","crunched":0,"start":2474992,"end":2626858,"audio":false},{"filename":"/localization/ja.lua","crunched":0,"start":2626858,"end":2795255,"audio":false},{"filename":"/localization/ko.lua","crunched":0,"start":2795255,"end":2955328,"audio":false},{"filename":"/localization/nl.lua","crunched":0,"start":2955328,"end":3108099,"audio":false},{"filename":"/localization/pl.lua","crunched":0,"start":3108099,"end":3262985,"audio":false},{"filename":"/localization/pt_BR.lua","crunched":0,"start":3262985,"end":3416367,"audio":false},{"filename":"/localization/ru.lua","crunched":0,"start":3416367,"end":3598238,"audio":false},{"filename":"/localization/zh_CN.lua","crunched":0,"start":3598238,"end":3745645,"audio":false},{"filename":"/localization/zh_TW.lua","crunched":0,"start":3745645,"end":3892687,"audio":false},{"filename":"/main.lua","crunched":0,"start":3892687,"end":3904663,"audio":false},{"filename":"/resources/fonts/GoNotoCJKCore.ttf","crunched":0,"start":3904663,"end":22404635,"audio":false},{"filename":"/resources/fonts/GoNotoCurrent-Bold.ttf","crunched":0,"start":22404635,"end":36938679,"audio":false},{"filename":"/resources/fonts/NotoSans-Bold.ttf","crunched":0,"start":36938679,"end":37521283,"audio":false},{"filename":"/resources/fonts/NotoSansJP-Bold.ttf","crunched":0,"start":37521283,"end":43249111,"audio":false},{"filename":"/resources/fonts/NotoSansKR-Bold.ttf","crunched":0,"start":43249111,"end":49439935,"audio":false},{"filename":"/resources/fonts/NotoSansSC-Bold.ttf","crunched":0,"start":49439935,"end":59990051,"audio":false},{"filename":"/resources/fonts/NotoSansTC-Bold.ttf","crunched":0,"start":59990051,"end":67095363,"audio":false},{"filename":"/resources/fonts/m6x11plus.ttf","crunched":0,"start":67095363,"end":67130428,"audio":false},{"filename":"/resources/gamecontrollerdb.txt","crunched":0,"start":67130428,"end":67528252,"audio":false},{"filename":"/resources/shaders/CRT.fs","crunched":0,"start":67528252,"end":67535522,"audio":false},{"filename":"/resources/shaders/background.fs","crunched":0,"start":67535522,"end":67538042,"audio":false},{"filename":"/resources/shaders/booster.fs","crunched":0,"start":67538042,"end":67543365,"audio":false},{"filename":"/resources/shaders/debuff.fs","crunched":0,"start":67543365,"end":67548529,"audio":false},{"filename":"/resources/shaders/dissolve.fs","crunched":0,"start":67548529,"end":67552798,"audio":false},{"filename":"/resources/shaders/flame.fs","crunched":0,"start":67552798,"end":67555647,"audio":false},{"filename":"/resources/shaders/flash.fs","crunched":0,"start":67555647,"end":67556548,"audio":false},{"filename":"/resources/shaders/foil.fs","crunched":0,"start":67556548,"end":67562483,"audio":false},{"filename":"/resources/shaders/gold_seal.fs","crunched":0,"start":67562483,"end":67563284,"audio":false},{"filename":"/resources/shaders/holo.fs","crunched":0,"start":67563284,"end":67569291,"audio":false},{"filename":"/resources/shaders/hologram.fs","crunched":0,"start":67569291,"end":67575053,"audio":false},{"filename":"/resources/shaders/negative.fs","crunched":0,"start":67575053,"end":67579947,"audio":false},{"filename":"/resources/shaders/negative_shine.fs","crunched":0,"start":67579947,"end":67584857,"audio":false},{"filename":"/resources/shaders/played.fs","crunched":0,"start":67584857,"end":67589647,"audio":false},{"filename":"/resources/shaders/polychrome.fs","crunched":0,"start":67589647,"end":67595473,"audio":false},{"filename":"/resources/shaders/skew.fs","crunched":0,"start":67595473,"end":67596144,"audio":false},{"filename":"/resources/shaders/splash.fs","crunched":0,"start":67596144,"end":67598751,"audio":false},{"filename":"/resources/shaders/vortex.fs","crunched":0,"start":67598751,"end":67599562,"audio":false},{"filename":"/resources/shaders/voucher.fs","crunched":0,"start":67599562,"end":67604391,"audio":false},{"filename":"/resources/sounds/ambientFire1.ogg","crunched":0,"start":67604391,"end":68082722,"audio":true},{"filename":"/resources/sounds/ambientFire2.ogg","crunched":0,"start":68082722,"end":68591219,"audio":true},{"filename":"/resources/sounds/ambientFire3.ogg","crunched":0,"start":68591219,"end":69094776,"audio":true},{"filename":"/resources/sounds/ambientOrgan1.ogg","crunched":0,"start":69094776,"end":69475729,"audio":true},{"filename":"/resources/sounds/button.ogg","crunched":0,"start":69475729,"end":69483862,"audio":true},{"filename":"/resources/sounds/cancel.ogg","crunched":0,"start":69483862,"end":69493942,"audio":true},{"filename":"/resources/sounds/card1.ogg","crunched":0,"start":69493942,"end":69507880,"audio":true},{"filename":"/resources/sounds/card3.ogg","crunched":0,"start":69507880,"end":69519752,"audio":true},{"filename":"/resources/sounds/cardFan2.ogg","crunched":0,"start":69519752,"end":69536221,"audio":true},{"filename":"/resources/sounds/cardSlide1.ogg","crunched":0,"start":69536221,"end":69547149,"audio":true},{"filename":"/resources/sounds/cardSlide2.ogg","crunched":0,"start":69547149,"end":69557032,"audio":true},{"filename":"/resources/sounds/chips1.ogg","crunched":0,"start":69557032,"end":69566016,"audio":true},{"filename":"/resources/sounds/chips2.ogg","crunched":0,"start":69566016,"end":69578133,"audio":true},{"filename":"/resources/sounds/coin1.ogg","crunched":0,"start":69578133,"end":69589442,"audio":true},{"filename":"/resources/sounds/coin2.ogg","crunched":0,"start":69589442,"end":69599168,"audio":true},{"filename":"/resources/sounds/coin3.ogg","crunched":0,"start":69599168,"end":69610831,"audio":true},{"filename":"/resources/sounds/coin4.ogg","crunched":0,"start":69610831,"end":69621356,"audio":true},{"filename":"/resources/sounds/coin5.ogg","crunched":0,"start":69621356,"end":69634458,"audio":true},{"filename":"/resources/sounds/coin6.ogg","crunched":0,"start":69634458,"end":69652509,"audio":true},{"filename":"/resources/sounds/coin7.ogg","crunched":0,"start":69652509,"end":69663824,"audio":true},{"filename":"/resources/sounds/crumple1.ogg","crunched":0,"start":69663824,"end":69678008,"audio":true},{"filename":"/resources/sounds/crumple2.ogg","crunched":0,"start":69678008,"end":69692344,"audio":true},{"filename":"/resources/sounds/crumple3.ogg","crunched":0,"start":69692344,"end":69705628,"audio":true},{"filename":"/resources/sounds/crumple4.ogg","crunched":0,"start":69705628,"end":69718760,"audio":true},{"filename":"/resources/sounds/crumple5.ogg","crunched":0,"start":69718760,"end":69732566,"audio":true},{"filename":"/resources/sounds/crumpleLong1.ogg","crunched":0,"start":69732566,"end":69783704,"audio":true},{"filename":"/resources/sounds/crumpleLong2.ogg","crunched":0,"start":69783704,"end":69838446,"audio":true},{"filename":"/resources/sounds/explosion1.ogg","crunched":0,"start":69838446,"end":69886872,"audio":true},{"filename":"/resources/sounds/explosion_buildup1.ogg","crunched":0,"start":69886872,"end":69918723,"audio":true},{"filename":"/resources/sounds/explosion_release1.ogg","crunched":0,"start":69918723,"end":69950721,"audio":true},{"filename":"/resources/sounds/foil1.ogg","crunched":0,"start":69950721,"end":69959487,"audio":true},{"filename":"/resources/sounds/foil2.ogg","crunched":0,"start":69959487,"end":69969029,"audio":true},{"filename":"/resources/sounds/generic1.ogg","crunched":0,"start":69969029,"end":69976164,"audio":true},{"filename":"/resources/sounds/glass1.ogg","crunched":0,"start":69976164,"end":69993118,"audio":true},{"filename":"/resources/sounds/glass2.ogg","crunched":0,"start":69993118,"end":70009915,"audio":true},{"filename":"/resources/sounds/glass3.ogg","crunched":0,"start":70009915,"end":70026487,"audio":true},{"filename":"/resources/sounds/glass4.ogg","crunched":0,"start":70026487,"end":70043991,"audio":true},{"filename":"/resources/sounds/glass5.ogg","crunched":0,"start":70043991,"end":70061126,"audio":true},{"filename":"/resources/sounds/glass6.ogg","crunched":0,"start":70061126,"end":70079171,"audio":true},{"filename":"/resources/sounds/gold_seal.ogg","crunched":0,"start":70079171,"end":70092455,"audio":true},{"filename":"/resources/sounds/gong.ogg","crunched":0,"start":70092455,"end":70110600,"audio":true},{"filename":"/resources/sounds/highlight1.ogg","crunched":0,"start":70110600,"end":70117787,"audio":true},{"filename":"/resources/sounds/highlight2.ogg","crunched":0,"start":70117787,"end":70131171,"audio":true},{"filename":"/resources/sounds/holo1.ogg","crunched":0,"start":70131171,"end":70143726,"audio":true},{"filename":"/resources/sounds/introPad1.ogg","crunched":0,"start":70143726,"end":70477744,"audio":true},{"filename":"/resources/sounds/magic_crumple.ogg","crunched":0,"start":70477744,"end":70563873,"audio":true},{"filename":"/resources/sounds/magic_crumple2.ogg","crunched":0,"start":70563873,"end":70599203,"audio":true},{"filename":"/resources/sounds/magic_crumple3.ogg","crunched":0,"start":70599203,"end":70623633,"audio":true},{"filename":"/resources/sounds/multhit1.ogg","crunched":0,"start":70623633,"end":70635715,"audio":true},{"filename":"/resources/sounds/multhit2.ogg","crunched":0,"start":70635715,"end":70650667,"audio":true},{"filename":"/resources/sounds/music1.ogg","crunched":0,"start":70650667,"end":73589409,"audio":true},{"filename":"/resources/sounds/music2.ogg","crunched":0,"start":73589409,"end":76204678,"audio":true},{"filename":"/resources/sounds/music3.ogg","crunched":0,"start":76204678,"end":78715736,"audio":true},{"filename":"/resources/sounds/music4.ogg","crunched":0,"start":78715736,"end":81524133,"audio":true},{"filename":"/resources/sounds/music5.ogg","crunched":0,"start":81524133,"end":84369961,"audio":true},{"filename":"/resources/sounds/negative.ogg","crunched":0,"start":84369961,"end":84383159,"audio":true},{"filename":"/resources/sounds/other1.ogg","crunched":0,"start":84383159,"end":84395307,"audio":true},{"filename":"/resources/sounds/paper1.ogg","crunched":0,"start":84395307,"end":84400579,"audio":true},{"filename":"/resources/sounds/polychrome1.ogg","crunched":0,"start":84400579,"end":84430600,"audio":true},{"filename":"/resources/sounds/slice1.ogg","crunched":0,"start":84430600,"end":84439097,"audio":true},{"filename":"/resources/sounds/splash_buildup.ogg","crunched":0,"start":84439097,"end":84778656,"audio":true},{"filename":"/resources/sounds/tarot1.ogg","crunched":0,"start":84778656,"end":84787777,"audio":true},{"filename":"/resources/sounds/tarot2.ogg","crunched":0,"start":84787777,"end":84798599,"audio":true},{"filename":"/resources/sounds/timpani.ogg","crunched":0,"start":84798599,"end":84812790,"audio":true},{"filename":"/resources/sounds/voice1.ogg","crunched":0,"start":84812790,"end":84819874,"audio":true},{"filename":"/resources/sounds/voice10.ogg","crunched":0,"start":84819874,"end":84826965,"audio":true},{"filename":"/resources/sounds/voice11.ogg","crunched":0,"start":84826965,"end":84833954,"audio":true},{"filename":"/resources/sounds/voice2.ogg","crunched":0,"start":84833954,"end":84840974,"audio":true},{"filename":"/resources/sounds/voice3.ogg","crunched":0,"start":84840974,"end":84848073,"audio":true},{"filename":"/resources/sounds/voice4.ogg","crunched":0,"start":84848073,"end":84855436,"audio":true},{"filename":"/resources/sounds/voice5.ogg","crunched":0,"start":84855436,"end":84862631,"audio":true},{"filename":"/resources/sounds/voice6.ogg","crunched":0,"start":84862631,"end":84869750,"audio":true},{"filename":"/resources/sounds/voice7.ogg","crunched":0,"start":84869750,"end":84876811,"audio":true},{"filename":"/resources/sounds/voice8.ogg","crunched":0,"start":84876811,"end":84883975,"audio":true},{"filename":"/resources/sounds/voice9.ogg","crunched":0,"start":84883975,"end":84891141,"audio":true},{"filename":"/resources/sounds/whoosh.ogg","crunched":0,"start":84891141,"end":84901053,"audio":true},{"filename":"/resources/sounds/whoosh1.ogg","crunched":0,"start":84901053,"end":84913955,"audio":true},{"filename":"/resources/sounds/whoosh2.ogg","crunched":0,"start":84913955,"end":84926803,"audio":true},{"filename":"/resources/sounds/whoosh_long.ogg","crunched":0,"start":84926803,"end":85040984,"audio":true},{"filename":"/resources/sounds/win.ogg","crunched":0,"start":85040984,"end":85077550,"audio":true},{"filename":"/resources/textures/1x/8BitDeck.png","crunched":0,"start":85077550,"end":85138689,"audio":false},{"filename":"/resources/textures/1x/8BitDeck_opt2.png","crunched":0,"start":85138689,"end":85211224,"audio":false},{"filename":"/resources/textures/1x/BlindChips.png","crunched":0,"start":85211224,"end":85391099,"audio":false},{"filename":"/resources/textures/1x/Enhancers.png","crunched":0,"start":85391099,"end":85470450,"audio":false},{"filename":"/resources/textures/1x/Jokers.png","crunched":0,"start":85470450,"end":86135701,"audio":false},{"filename":"/resources/textures/1x/ShopSignAnimation.png","crunched":0,"start":86135701,"end":86149857,"audio":false},{"filename":"/resources/textures/1x/Tarots.png","crunched":0,"start":86149857,"end":86281529,"audio":false},{"filename":"/resources/textures/1x/Vouchers.png","crunched":0,"start":86281529,"end":86375273,"audio":false},{"filename":"/resources/textures/1x/balatro.png","crunched":0,"start":86375273,"end":86418811,"audio":false},{"filename":"/resources/textures/1x/balatro_alt.png","crunched":0,"start":86418811,"end":86453631,"audio":false},{"filename":"/resources/textures/1x/boosters.png","crunched":0,"start":86453631,"end":86653428,"audio":false},{"filename":"/resources/textures/1x/chips.png","crunched":0,"start":86653428,"end":86660667,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AC_1.png","crunched":0,"start":86660667,"end":86669495,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AC_2.png","crunched":0,"start":86669495,"end":86678321,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AU_1.png","crunched":0,"start":86678321,"end":86685680,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_AU_2.png","crunched":0,"start":86685680,"end":86694818,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_BUG_1.png","crunched":0,"start":86694818,"end":86705150,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_BUG_2.png","crunched":0,"start":86705150,"end":86716715,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_C7_1.png","crunched":0,"start":86716715,"end":86726017,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_C7_2.png","crunched":0,"start":86726017,"end":86735295,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CL_1.png","crunched":0,"start":86735295,"end":86744615,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CL_2.png","crunched":0,"start":86744615,"end":86753403,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CR_1.png","crunched":0,"start":86753403,"end":86762137,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CR_2.png","crunched":0,"start":86762137,"end":86771546,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CYP_1.png","crunched":0,"start":86771546,"end":86780305,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_CYP_2.png","crunched":0,"start":86780305,"end":86789082,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_D2_1.png","crunched":0,"start":86789082,"end":86797811,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_D2_2.png","crunched":0,"start":86797811,"end":86806595,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DBD_1.png","crunched":0,"start":86806595,"end":86815721,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DBD_2.png","crunched":0,"start":86815721,"end":86825093,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DS_1.png","crunched":0,"start":86825093,"end":86832988,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DS_2.png","crunched":0,"start":86832988,"end":86840908,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DTD_1.png","crunched":0,"start":86840908,"end":86848938,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_DTD_2.png","crunched":0,"start":86848938,"end":86857070,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_EG_1.png","crunched":0,"start":86857070,"end":86862913,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_EG_2.png","crunched":0,"start":86862913,"end":86869003,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_FO_1.png","crunched":0,"start":86869003,"end":86878329,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_FO_2.png","crunched":0,"start":86878329,"end":86887970,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_PC_1.png","crunched":0,"start":86887970,"end":86896122,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_PC_2.png","crunched":0,"start":86896122,"end":86904594,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_R_1.png","crunched":0,"start":86904594,"end":86915961,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_R_2.png","crunched":0,"start":86915961,"end":86927947,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SK_1.png","crunched":0,"start":86927947,"end":86938412,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SK_2.png","crunched":0,"start":86938412,"end":86948759,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STP_1.png","crunched":0,"start":86948759,"end":86957364,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STP_2.png","crunched":0,"start":86957364,"end":86965973,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STS_1.png","crunched":0,"start":86965973,"end":86975432,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_STS_2.png","crunched":0,"start":86975432,"end":86985603,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SV_1.png","crunched":0,"start":86985603,"end":86995217,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_SV_2.png","crunched":0,"start":86995217,"end":87005464,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TBoI_1.png","crunched":0,"start":87005464,"end":87013542,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TBoI_2.png","crunched":0,"start":87013542,"end":87021281,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TW_1.png","crunched":0,"start":87021281,"end":87030490,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_TW_2.png","crunched":0,"start":87030490,"end":87039575,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_VS_1.png","crunched":0,"start":87039575,"end":87047037,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_VS_2.png","crunched":0,"start":87047037,"end":87056189,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_WF_1.png","crunched":0,"start":87056189,"end":87064797,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_WF_2.png","crunched":0,"start":87064797,"end":87074945,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_XR_1.png","crunched":0,"start":87074945,"end":87084754,"audio":false},{"filename":"/resources/textures/1x/collabs/collab_XR_2.png","crunched":0,"start":87084754,"end":87094494,"audio":false},{"filename":"/resources/textures/1x/gamepad_ui.png","crunched":0,"start":87094494,"end":87135611,"audio":false},{"filename":"/resources/textures/1x/icons.png","crunched":0,"start":87135611,"end":87149123,"audio":false},{"filename":"/resources/textures/1x/localthunk-logo.png","crunched":0,"start":87149123,"end":87306943,"audio":false},{"filename":"/resources/textures/1x/playstack-logo.png","crunched":0,"start":87306943,"end":87480730,"audio":false},{"filename":"/resources/textures/1x/stickers.png","crunched":0,"start":87480730,"end":87490205,"audio":false},{"filename":"/resources/textures/1x/tags.png","crunched":0,"start":87490205,"end":87500998,"audio":false},{"filename":"/resources/textures/1x/ui_assets.png","crunched":0,"start":87500998,"end":87502593,"audio":false},{"filename":"/resources/textures/1x/ui_assets_opt2.png","crunched":0,"start":87502593,"end":87504173,"audio":false},{"filename":"/resources/textures/2x/8BitDeck.png","crunched":0,"start":87504173,"end":87664311,"audio":false},{"filename":"/resources/textures/2x/8BitDeck_opt2.png","crunched":0,"start":87664311,"end":87833972,"audio":false},{"filename":"/resources/textures/2x/BlindChips.png","crunched":0,"start":87833972,"end":88337138,"audio":false},{"filename":"/resources/textures/2x/Enhancers.png","crunched":0,"start":88337138,"end":88484180,"audio":false},{"filename":"/resources/textures/2x/Jokers.png","crunched":0,"start":88484180,"end":89875294,"audio":false},{"filename":"/resources/textures/2x/ShopSignAnimation.png","crunched":0,"start":89875294,"end":89911113,"audio":false},{"filename":"/resources/textures/2x/Tarots.png","crunched":0,"start":89911113,"end":90196420,"audio":false},{"filename":"/resources/textures/2x/Vouchers.png","crunched":0,"start":90196420,"end":90412424,"audio":false},{"filename":"/resources/textures/2x/balatro.png","crunched":0,"start":90412424,"end":90490239,"audio":false},{"filename":"/resources/textures/2x/balatro_alt.png","crunched":0,"start":90490239,"end":90557145,"audio":false},{"filename":"/resources/textures/2x/boosters.png","crunched":0,"start":90557145,"end":90892344,"audio":false},{"filename":"/resources/textures/2x/chips.png","crunched":0,"start":90892344,"end":90906010,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AC_1.png","crunched":0,"start":90906010,"end":90923325,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AC_2.png","crunched":0,"start":90923325,"end":90940677,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AU_1.png","crunched":0,"start":90940677,"end":90956369,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_AU_2.png","crunched":0,"start":90956369,"end":90973526,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_BUG_1.png","crunched":0,"start":90973526,"end":90992500,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_BUG_2.png","crunched":0,"start":90992500,"end":91012661,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_C7_1.png","crunched":0,"start":91012661,"end":91030110,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_C7_2.png","crunched":0,"start":91030110,"end":91047848,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CL_1.png","crunched":0,"start":91047848,"end":91065768,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CL_2.png","crunched":0,"start":91065768,"end":91082799,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CR_1.png","crunched":0,"start":91082799,"end":91099656,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CR_2.png","crunched":0,"start":91099656,"end":91117107,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CYP_1.png","crunched":0,"start":91117107,"end":91135013,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_CYP_2.png","crunched":0,"start":91135013,"end":91152862,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_D2_1.png","crunched":0,"start":91152862,"end":91169766,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_D2_2.png","crunched":0,"start":91169766,"end":91186724,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DBD_1.png","crunched":0,"start":91186724,"end":91204325,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DBD_2.png","crunched":0,"start":91204325,"end":91222131,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DS_1.png","crunched":0,"start":91222131,"end":91238746,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DS_2.png","crunched":0,"start":91238746,"end":91255388,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DTD_1.png","crunched":0,"start":91255388,"end":91271003,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_DTD_2.png","crunched":0,"start":91271003,"end":91286775,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_EG_1.png","crunched":0,"start":91286775,"end":91300266,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_EG_2.png","crunched":0,"start":91300266,"end":91314104,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_FO_1.png","crunched":0,"start":91314104,"end":91332003,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_FO_2.png","crunched":0,"start":91332003,"end":91350341,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_PC_1.png","crunched":0,"start":91350341,"end":91367361,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_PC_2.png","crunched":0,"start":91367361,"end":91384404,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_R_1.png","crunched":0,"start":91384404,"end":91405012,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_R_2.png","crunched":0,"start":91405012,"end":91426824,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SK_1.png","crunched":0,"start":91426824,"end":91446438,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SK_2.png","crunched":0,"start":91446438,"end":91465108,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STP_1.png","crunched":0,"start":91465108,"end":91482067,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STP_2.png","crunched":0,"start":91482067,"end":91499064,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STS_1.png","crunched":0,"start":91499064,"end":91517118,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_STS_2.png","crunched":0,"start":91517118,"end":91536406,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SV_1.png","crunched":0,"start":91536406,"end":91554038,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_SV_2.png","crunched":0,"start":91554038,"end":91572310,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TBoI_1.png","crunched":0,"start":91572310,"end":91588716,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TBoI_2.png","crunched":0,"start":91588716,"end":91605100,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TW_1.png","crunched":0,"start":91605100,"end":91622312,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_TW_2.png","crunched":0,"start":91622312,"end":91639504,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_VS_1.png","crunched":0,"start":91639504,"end":91655043,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_VS_2.png","crunched":0,"start":91655043,"end":91672265,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_WF_1.png","crunched":0,"start":91672265,"end":91689800,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_WF_2.png","crunched":0,"start":91689800,"end":91708743,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_XR_1.png","crunched":0,"start":91708743,"end":91727381,"audio":false},{"filename":"/resources/textures/2x/collabs/collab_XR_2.png","crunched":0,"start":91727381,"end":91745099,"audio":false},{"filename":"/resources/textures/2x/gamepad_ui.png","crunched":0,"start":91745099,"end":91862918,"audio":false},{"filename":"/resources/textures/2x/icons.png","crunched":0,"start":91862918,"end":91895191,"audio":false},{"filename":"/resources/textures/2x/localthunk-logo.png","crunched":0,"start":91895191,"end":92395941,"audio":false},{"filename":"/resources/textures/2x/playstack-logo.png","crunched":0,"start":92395941,"end":92854525,"audio":false},{"filename":"/resources/textures/2x/stickers.png","crunched":0,"start":92854525,"end":92882483,"audio":false},{"filename":"/resources/textures/2x/tags.png","crunched":0,"start":92882483,"end":92902956,"audio":false},{"filename":"/resources/textures/2x/ui_assets.png","crunched":0,"start":92902956,"end":92906391,"audio":false},{"filename":"/resources/textures/2x/ui_assets_opt2.png","crunched":0,"start":92906391,"end":92909826,"audio":false},{"filename":"/resources/textures/README.txt","crunched":0,"start":92909826,"end":92910255,"audio":false},{"filename":"/tag.lua","crunched":0,"start":92910255,"end":92935394,"audio":false},{"filename":"/version.jkr","crunched":0,"start":92935394,"end":92935437,"audio":false}]});

})();
