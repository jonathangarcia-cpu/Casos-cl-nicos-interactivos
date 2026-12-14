/* Apariencia: modo claro u oscuro y tamaño de letra. Se carga en <head> para que la página no parpadee. */
(function () {
  'use strict';
  var K = 'cc_apariencia';
  var raiz = document.documentElement;
  var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function leer() { try { return JSON.parse(localStorage.getItem(K)) || {}; } catch (e) { return {}; } }
  function aplicar() {
    var p = leer();
    var oscuro = p.tema === 'oscuro' || (p.tema !== 'claro' && mq && mq.matches);
    raiz.setAttribute('data-tema', oscuro ? 'oscuro' : 'claro');
    raiz.setAttribute('data-letra', p.letra === 'grande' ? 'grande' : 'normal');
  }
  aplicar();
  if (mq && mq.addEventListener) mq.addEventListener('change', aplicar);
  window.CCTema = {
    leer: leer,
    poner: function (cambio) {
      var p = leer();
      for (var k in cambio) p[k] = cambio[k];
      try { localStorage.setItem(K, JSON.stringify(p)); } catch (e) { /* sin almacenamiento */ }
      aplicar();
    }
  };
})();
