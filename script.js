/* =========================================================
   Jobson Berto — ficha técnica
   Conversor ao vivo + navegação
   ========================================================= */
(function () {
  'use strict';

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- 1. conversor ao vivo ---------- */

  var CURRENCIES = [
    { code: 'BRL', label: 'Real brasileiro', symbol: 'R$' },
    { code: 'USD', label: 'Dólar americano', symbol: 'US$' },
    { code: 'EUR', label: 'Euro', symbol: '€' },
    { code: 'GBP', label: 'Libra esterlina', symbol: '£' },
    { code: 'JPY', label: 'Iene japonês', symbol: '¥' },
    { code: 'CHF', label: 'Franco suíço', symbol: 'CHF' },
    { code: 'CAD', label: 'Dólar canadense', symbol: 'CA$' },
    { code: 'AUD', label: 'Dólar australiano', symbol: 'A$' },
    { code: 'ARS', label: 'Peso argentino', symbol: 'AR$' },
    { code: 'CNY', label: 'Yuan chinês', symbol: '¥' }
  ];

  // valores guardados para quando a rede falhar (aproximados, só para não quebrar a página)
  var OFFLINE_RATES = {
    BRL: { USD: 0.17566, EUR: 0.16172, GBP: 0.13508, JPY: 27.19, CHF: 0.14845, CAD: 0.24000, AUD: 0.27000, ARS: 155.10, CNY: 1.2613 },
    USD: { BRL: 5.6923, EUR: 0.9207, GBP: 0.7690, JPY: 154.80, CHF: 0.8450, CAD: 1.3660, AUD: 1.5370, ARS: 883.00, CNY: 7.1800 },
    EUR: { BRL: 6.1834, USD: 1.0862, GBP: 0.8350, JPY: 168.10, CHF: 0.9180, CAD: 1.4830, AUD: 1.6690, ARS: 959.00, CNY: 7.8000 }
  };

  var form = document.getElementById('conv-form');
  var amountEl = document.getElementById('conv-amount');
  var fromEl = document.getElementById('conv-from');
  var toEl = document.getElementById('conv-to');
  var valueEl = document.getElementById('conv-value');
  var rateEl = document.getElementById('conv-rate');
  var statusEl = document.getElementById('conv-status');
  var statusText = document.getElementById('conv-status-text');

  function fillSelects() {
    if (!fromEl || !toEl) return;
    CURRENCIES.forEach(function (cur) {
      [fromEl, toEl].forEach(function (select) {
        var opt = document.createElement('option');
        opt.value = cur.code;
        opt.textContent = cur.code + ' — ' + cur.label;
        select.appendChild(opt);
      });
    });
    fromEl.value = 'BRL';
    toEl.value = 'USD';
  }

  function formatMoney(value, code) {
    try {
      return new Intl.NumberFormat('pt-BR', {
        style: 'currency',
        currency: code,
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      }).format(value);
    } catch (err) {
      return value.toFixed(2).replace('.', ',') + ' ' + code;
    }
  }

  function formatRate(rate) {
    var digits = rate < 1 ? 6 : 4;
    var text = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: digits }).format(rate);
    return text.indexOf(',') > -1 ? text.replace(/0+$/, '').replace(/,$/, '') : text;
  }

  function formatDate(value) {
    var date = value ? new Date(value) : new Date();
    if (isNaN(date.getTime())) return null;
    return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(date);
  }

  function setStatus(text, mode) {
    if (!statusEl || !statusText) return;
    statusText.textContent = text;
    statusEl.classList.remove('is-live', 'is-error');
    if (mode) statusEl.classList.add(mode);
  }

  // busca a taxa em duas fontes; a segunda cobre a queda da primeira
  function fetchRate(from, to) {
    var primary = fetch('https://open.er-api.com/v6/latest/' + encodeURIComponent(from))
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        var rate = data && data.rates ? data.rates[to] : undefined;
        if (!rate) throw new Error('taxa não encontrada');
        return { rate: rate, when: data.time_last_update_utc || data.time_last_update_unix, source: 'open.er-api.com' };
      });

    var backup = fetch('https://latest.currency-api.pages.dev/v1/currencies/' + from.toLowerCase() + '.json')
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        var base = data && data[from.toLowerCase()];
        var rate = base ? base[to.toLowerCase()] : undefined;
        if (!rate) throw new Error('taxa não encontrada');
        return { rate: rate, when: new Date().toISOString(), source: 'currency-api.pages.dev' };
      });

    return Promise.race([
      primary,
      backup.then(function (data) {
        return data;
      }, function () {
        throw new Error('fonte secundária indisponível');
      })
    ]).catch(function (err) {
      var offline = OFFLINE_RATES[from] && OFFLINE_RATES[from][to];
      if (offline) {
        return { rate: offline, when: null, source: 'guardado' };
      }
      throw err;
    });
  }

  var firstPaint = true;

  function animateValue(target, code) {
    if (!valueEl) return;
    if (reduceMotion) {
      valueEl.textContent = formatMoney(target, code);
      valueEl.classList.remove('is-loading');
      return;
    }
    var start = performance.now();
    var duration = 850;
    function step(now) {
      var progress = Math.min((now - start) / duration, 1);
      var eased = 1 - Math.pow(1 - progress, 3);
      valueEl.textContent = formatMoney(target * eased, code);
      if (progress < 1) requestAnimationFrame(step);
      else valueEl.classList.remove('is-loading');
    }
    requestAnimationFrame(step);
  }

  function convert() {
    if (!form) return;
    var amount = Number(String(amountEl.value).replace(',', '.'));
    var from = fromEl.value;
    var to = toEl.value;

    if (!amount || amount <= 0) {
      if (valueEl) {
        valueEl.textContent = '—';
        valueEl.classList.remove('is-loading');
      }
      if (rateEl) rateEl.textContent = 'informe um valor maior que zero';
      setStatus('sem valor', 'is-error');
      return;
    }

    if (from === to) {
      if (valueEl) valueEl.textContent = formatMoney(amount, to);
      if (rateEl) rateEl.textContent = '1 ' + from + ' = 1 ' + to;
      setStatus('mesma moeda', null);
      return;
    }

    setStatus('consultando api', null);
    if (valueEl) valueEl.classList.add('is-loading');
    if (rateEl) rateEl.textContent = 'buscando cotação…';

    fetchRate(from, to).then(function (data) {
      var converted = amount * data.rate;
      if (valueEl) {
        if (firstPaint) {
          animateValue(converted, to);
          firstPaint = false;
        } else {
          valueEl.textContent = formatMoney(converted, to);
          valueEl.classList.remove('is-loading');
        }
      }
      var when = data.source === 'guardado' ? null : formatDate(data.when);
      if (rateEl) {
        rateEl.textContent = '1 ' + from + ' = ' + formatRate(data.rate) + ' ' + to +
          (when ? ' · cotação de ' + when : ' · cotação guardada (sem conexão)');
      }
      setStatus(data.source === 'guardado' ? 'sem conexão · valor guardado' : 'api ativa', 'is-live');
    }).catch(function () {
      if (valueEl) {
        valueEl.textContent = '—';
        valueEl.classList.remove('is-loading');
      }
      if (rateEl) rateEl.textContent = 'não foi possível consultar a cotação agora';
      setStatus('api indisponível', 'is-error');
    });
  }

  fillSelects();
  if (form) {
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      convert();
    });
    [fromEl, toEl].forEach(function (select) {
      if (select) select.addEventListener('change', convert);
    });
  }
  if (amountEl) {
    amountEl.addEventListener('change', convert);
  }
  convert();

  /* ---------- 2. progresso de leitura ---------- */

  var bar = document.getElementById('scroll-progress-bar');
  function updateProgress() {
    if (!bar) return;
    var max = document.documentElement.scrollHeight - window.innerHeight;
    var ratio = max > 0 ? window.scrollY / max : 0;
    bar.style.width = Math.min(Math.max(ratio, 0), 1) * 100 + '%';
  }
  window.addEventListener('scroll', updateProgress, { passive: true });
  window.addEventListener('resize', updateProgress);
  updateProgress();

  /* ---------- 3. seção ativa no menu ---------- */

  var links = Array.prototype.slice.call(document.querySelectorAll('.nav__links a'));
  var sections = links
    .map(function (link) {
      var id = link.getAttribute('href');
      return id && id.charAt(0) === '#' ? document.querySelector(id) : null;
    })
    .filter(Boolean);

  if (sections.length && 'IntersectionObserver' in window) {
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        links.forEach(function (link) {
          link.classList.toggle('is-active', link.getAttribute('href') === '#' + entry.target.id);
        });
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    sections.forEach(function (section) { observer.observe(section); });
  }

  /* ---------- 4. nav com fundo ao rolar ---------- */

  var nav = document.querySelector('.nav');
  function updateNav() {
    if (!nav) return;
    nav.classList.toggle('is-scrolled', window.scrollY > 24);
  }
  window.addEventListener('scroll', updateNav, { passive: true });
  updateNav();

  /* ---------- 5. copiar e-mail ---------- */

  var copyBtn = document.getElementById('copy-mail');
  var copyText = document.getElementById('copy-mail-text');
  var copyTimer;

  function copyFallback(text) {
    var area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
    document.body.removeChild(area);
    return ok;
  }

  if (copyBtn && copyText) {
    copyBtn.addEventListener('click', function () {
      var mail = copyBtn.getAttribute('data-mail') || '';
      var done = function () {
        copyText.textContent = 'Copiado';
        clearTimeout(copyTimer);
        copyTimer = setTimeout(function () { copyText.textContent = 'Copiar e-mail'; }, 2200);
      };
      var fail = function () {
        copyText.textContent = 'Selecione o e-mail';
        clearTimeout(copyTimer);
        copyTimer = setTimeout(function () { copyText.textContent = 'Copiar e-mail'; }, 2600);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(mail).then(done).catch(function () {
          if (copyFallback(mail)) done(); else fail();
        });
      } else if (copyFallback(mail)) {
        done();
      } else {
        fail();
      }
    });
  }
})();
