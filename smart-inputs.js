(() => {
  const editable = 'input:not([type="file"], [type="hidden"], [readonly], [disabled]), textarea:not([readonly], [disabled])';
  const autofillControls = 'form, select, textarea, input:not([type="hidden"], [type="file"], [type="button"], [type="submit"], [type="reset"], [type="image"], [type="checkbox"], [type="radio"])';
  const feedback = new WeakMap();
  let nextId = 0;

  const keyboardModes = {
    phone: 'numeric', date: 'numeric', integer: 'numeric', decimal: 'decimal',
    measurement: 'decimal', email: 'email', search: 'search', code: 'text',
    vin: 'text', name: 'text', prose: 'text'
  };

  function fieldKind(field) {
    const { id, type, placeholder } = field;
    const hint = placeholder.replace(/\s/g, '');
    if ((type === 'search' && !field.hasAttribute('data-office-entry')) || /search/i.test(id)) return 'search';
    if (type === 'email') return 'email';
    if (type === 'tel' || field.inputMode === 'tel' || /^(?:f-tnum|custPhone|customerContact|contactNo|mobileNo)$/i.test(id)) return 'phone';
    if (field.matches('.kr-vin') || /^(?:f-vin|vin(?:_number|No)?|sh\d+_?vin)$/i.test(id)) return 'vin';
    if (/DD([/-])MM\1YYYY/i.test(hint) || /^sh\d+DT$/.test(id)) return 'date';
    if (field.matches('.kr-ro, .kr-keycode') || /^(?:regNo|repairOrderNo|f-(?:ro|dcode|cpno|dtc)|kc-dcode|dealerCode|DLR_CD|chassis|engineNo|tmNumber|causalPartNo|partLotNo|part\d+(?:No|Tag)|labour\d+OpCode|part_number_\d+|labour_code_\d+|sh\d+(?:DC|RO|_dealer_no|_ro_no|_reg_no)|ROM_ID|DTC|battSerial|result_slip)$/i.test(id)) return 'code';
    if (/mileage|^KMS$|^sh\d+(?:KMS?|N)$|^si_no_(?:labour_)?\d+$|^num(?:Items|Vehicles)$/i.test(id) || field.matches('.kr-mileage')) return 'integer';
    if (hint === '0' || /_share_pct_|_total_cost_with_tax$/.test(id)) return 'decimal';
    if (/^(?:pdi|analyser)_(?:voltage|cca|soc)$/.test(id)) return 'measurement';
    if (/^(?:p-nameInput|f-(?:tname|dname)|kc-(?:rname|dname|tpsm)|custName|dealerName|DLR_NM|serviceManager|warrantyManager|partsManager|serviceAdvisor)$/i.test(id)) return 'name';
    return 'prose';
  }

  function sentenceCase(value) {
    return value.replace(/(^\s*|[.!?]\s+|\n\s*)(\p{Ll})/gu, (_, prefix, initial) => prefix + initial.toUpperCase());
  }

  function phoneDigits(value) {
    return value.normalize('NFKC')
      .replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) & 15))
      .replace(/[^0-9]/g, '');
  }

  function numericValue(value, kind) {
    const trimmed = value.trim();
    // Recognize standard and Indian grouping without guessing an ambiguous decimal separator.
    if (/^\d{1,3}(?:,\d{3})+(?:\.\d+)?$|^\d{1,2}(?:,\d{2})+,\d{3}(?:\.\d+)?$/.test(trimmed)) {
      return trimmed.replaceAll(',', '');
    }
    if (kind === 'decimal' && /^\d+,\d{1,2}$/.test(trimmed)) return trimmed.replace(',', '.');
    return value;
  }

  function setFeedback(field, message) {
    let hint = feedback.get(field);
    if (message && !hint && field.parentElement) {
      hint = document.createElement('small');
      hint.className = 'smart-feedback';
      hint.id = 'office-field-feedback-' + ++nextId;
      hint.setAttribute('aria-live', 'polite');
      const anchor = field.closest('.date-trigger') || field;
      anchor.after(hint);
      feedback.set(field, hint);
      const descriptions = field.getAttribute('aria-describedby');
      field.setAttribute('aria-describedby', [descriptions, hint.id].filter(Boolean).join(' '));
    }
    if (hint) {
      hint.textContent = message;
      hint.hidden = !message;
    }
    if (message) field.setAttribute('aria-invalid', 'true');
    else if (hint) field.removeAttribute('aria-invalid');
  }

  function normalize(field, value, transformPrefix) {
    if (field.value === value) return;
    const caret = field.selectionStart;
    const position = caret === null ? null : transformPrefix
      ? transformPrefix(field.value.slice(0, caret)).length
      : Math.max(0, caret + value.length - field.value.length);
    field.value = value;
    if (position !== null) field.setSelectionRange(position, position);
  }

  function onInput(event) {
    const field = event.target;
    if (!field.matches(editable) || event.isComposing) return;
    const kind = fieldKind(field);
    if (kind === 'phone') normalize(field, phoneDigits(field.value), phoneDigits);
    if (kind === 'prose' && !field.matches('.cs-input')) normalize(field, sentenceCase(field.value));
    if (event.inputType === 'insertFromPaste' && (kind === 'integer' || kind === 'decimal')) {
      normalize(field, numericValue(field.value, kind));
    }
    if (kind === 'vin') normalize(field, field.value.toUpperCase().replace(/[\s-]+/g, ''));
    if (kind === 'code') normalize(field, field.value.toUpperCase());
    if (kind === 'date') {
      const value = field.value.trim();
      const separator = field.placeholder.includes('/') ? '/' : '-';
      const parts = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(value);
      if (/^\d{8}$/.test(value)) {
        normalize(field, [value.slice(0, 2), value.slice(2, 4), value.slice(4)].join(separator));
      } else if (parts) {
        normalize(field, [parts[1].padStart(2, '0'), parts[2].padStart(2, '0'), parts[3]].join(separator));
      }
    }
    setFeedback(field, '');
  }

  function dateIsValid(value) {
    const parts = /^(\d{2})[/-](\d{2})[/-](\d{4})$/.exec(value);
    if (!parts) return false;
    const [day, month, year] = parts.slice(1).map(Number);
    const date = new Date(year, month - 1, day);
    return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
  }

  function enhanceField(field) {
    const kind = fieldKind(field);
    field.inputMode = keyboardModes[kind];
    if (kind === 'phone') {
      field.type = 'tel';
    } else if (field.type === 'text') {
      if (kind !== 'search') {
        field.setAttribute('data-office-entry', '');
        field.enterKeyHint = 'done';
      }
      field.type = 'search';
    }
    if (kind === 'date' && field.id.startsWith('di_') && field.tabIndex < 0) field.tabIndex = 0;
    field.autocapitalize = kind === 'prose' ? 'sentences' : kind === 'name' ? 'words'
      : kind === 'vin' || kind === 'code' ? 'characters' : 'off';
    field.spellcheck = kind === 'prose' && !field.matches('.cs-input');
    const label = field.closest('.field, .field-col')?.querySelector('label');
    if (label && !label.htmlFor && !label.control && field.id) label.htmlFor = field.id;
    if (!field.labels?.length && !field.hasAttribute('aria-label') && field.placeholder) {
      field.setAttribute('aria-label', label?.textContent.trim() || field.placeholder);
    }
  }

  function handleSelectKeys(event) {
    if (!['ArrowDown', 'ArrowUp', 'Escape'].includes(event.key)) return;
    const triggerSelector = '.custom-select-trigger, .cs-trigger';
    const optionSelector = '.cs-opt, .cs-option';
    const control = event.target.closest(triggerSelector + ', ' + optionSelector);
    const wrapper = control?.closest('.custom-select-wrap, .cs-wrap');
    const trigger = wrapper?.querySelector(triggerSelector);
    if (!trigger) return;
    const popup = wrapper.querySelector('.custom-select-opts, .cs-opts');
    const toggle = trigger.querySelector('.cs-arr[role="button"]') || trigger;
    const open = popup?.classList.contains('open');
    const options = [...wrapper.querySelectorAll(optionSelector)].filter(option => option.getClientRects().length);
    if (event.key === 'Escape') {
      if (!open) return;
      event.preventDefault();
      toggle.click();
      (trigger.querySelector('input') || trigger).focus();
      return;
    }
    event.preventDefault();
    if (!open) {
      trigger.click();
      const first = [...wrapper.querySelectorAll(optionSelector)].find(option => option.getClientRects().length);
      if (first) {
        if (!first.hasAttribute('tabindex')) first.tabIndex = -1;
        first.focus();
      }
      return;
    }
    if (!options.length) return;
    const current = options.indexOf(control);
    const next = current < 0 ? (event.key === 'ArrowDown' ? 0 : options.length - 1)
      : (current + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
    if (!options[next].hasAttribute('tabindex')) options[next].tabIndex = -1;
    options[next].focus();
  }

  document.addEventListener('input', onInput, true);
  document.addEventListener('focusin', event => {
    if (event.target.matches(autofillControls)) prepareControl(event.target);
  });
  document.addEventListener('focusout', event => {
    const field = event.target;
    if (!field.matches(editable)) return;
    const kind = fieldKind(field);
    if (kind === 'integer' || kind === 'decimal') {
      const cleaned = numericValue(field.value, kind);
      if (cleaned !== field.value) {
        field.value = cleaned;
        field.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }
    const value = field.value.trim();
    let message = '';
    if (value && kind === 'vin' && !/^[A-HJ-NPR-Z0-9]{17}$/.test(value)) {
      message = 'Use 17 VIN characters (digits and letters other than I, O and Q).';
    } else if (value && kind === 'phone' && !/^\d{7,15}$/.test(value)) {
      message = 'Enter a phone number with 7 to 15 digits.';
    } else if (value && kind === 'integer' && !/^\d+$/.test(value)) {
      message = 'Enter a whole number of zero or more.';
    } else if (value && kind === 'decimal' && !/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)) {
      message = 'Enter a number of zero or more.';
    } else if (value && /_share_pct_/.test(field.id) && Number(value) > 100) {
      message = 'Enter a percentage from 0 to 100.';
    } else if (value && kind === 'date' && !(field.id === 'di_f-proddate' && value.toUpperCase() === 'NA') && !dateIsValid(value)) {
      message = 'Enter a real date in ' + (field.placeholder.includes('/') ? 'DD/MM/YYYY.' : 'DD-MM-YYYY.');
    }
    setFeedback(field, message);
  });
  document.addEventListener('keydown', handleSelectKeys);
  document.addEventListener('keydown', event => {
    // Escape should keep the value in data-entry fields that use the search input type.
    if (event.key === 'Escape' && event.target.matches('input[data-office-entry]')) event.preventDefault();
  });
  function prepareControl(control) {
    if (control.matches(autofillControls)) control.setAttribute('autocomplete', 'off');
    if (control.matches(editable)) enhanceField(control);
  }

  function enhanceWithin(root) {
    if (root.matches) prepareControl(root);
    root.querySelectorAll?.(autofillControls).forEach(prepareControl);
  }

  document.addEventListener('DOMContentLoaded', () => {
    enhanceWithin(document);
    const actions = document.querySelector('.form-actions');
    if (actions) {
      const idleDelay = 3000;
      let hideActions;
      function showActions() {
        window.clearTimeout(hideActions);
        if (!actions.offsetHeight) return;
        actions.classList.remove('is-idle');
        hideActions = window.setTimeout(() => actions.classList.add('is-idle'), idleDelay);
      }
      const actionSize = new ResizeObserver(() => {
        const height = actions.offsetHeight;
        document.documentElement.style.setProperty('--form-actions-clearance', height ? (height + 8) + 'px' : '0px');
        showActions();
      });
      actionSize.observe(actions, { box: 'border-box' });
      window.addEventListener('scroll', showActions, { capture: true, passive: true });
      document.addEventListener('touchmove', showActions, { passive: true });
      actions.addEventListener('focusin', showActions);
      actions.addEventListener('focusout', showActions);
      actions.addEventListener('pointerup', showActions);
    }
    const observer = new MutationObserver(records => {
      for (const record of records) {
        for (const node of record.addedNodes) enhanceWithin(node);
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  });
})();
