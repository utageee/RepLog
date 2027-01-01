/* =========================================================
   app.js ― 画面の担当
   ---------------------------------------------------------
   ・入力フォームの表示と操作（種目追加、セット追加・削除）
   ・履歴の一覧表示
   ・JSONエクスポート
   データの保存・読み込みは必ず RepLogStorage（storage.js）経由で行い、
   localStorage を直接さわらないようにしています。
   ========================================================= */
(function () {
  'use strict';

  var storage = window.RepLogStorage;

  // 選択できる種目（ここに追加すれば選択肢が増えます）
  var EXERCISES = [
    'ベンチプレス',
    '懸垂',
    'レッグプレス',
    'ラットプルダウン',
    'プリチャーカール',
    'スクワット',
    'デッドリフト',
    'ショルダープレス'
  ];
  var CUSTOM_OPTION_VALUE = '__custom__';

  // ---------- 画面の要素 ----------
  var dateInput = document.getElementById('date-input');
  var exerciseSelect = document.getElementById('exercise-select');
  var customExerciseInput = document.getElementById('custom-exercise-input');
  var addExerciseBtn = document.getElementById('add-exercise-btn');
  var exerciseList = document.getElementById('exercise-list');
  var emptyDraftMessage = document.getElementById('empty-draft-message');
  var saveBtn = document.getElementById('save-btn');
  var editBanner = document.getElementById('edit-banner');
  var editBannerText = document.getElementById('edit-banner-text');
  var cancelEditBtn = document.getElementById('cancel-edit-btn');
  var SAVE_LABEL_NEW = saveBtn.textContent; // 「この日のトレーニングを保存」
  var SAVE_LABEL_EDIT = '変更を保存';
  var exportBtn = document.getElementById('export-btn');
  var historyList = document.getElementById('history-list');
  var emptyHistoryMessage = document.getElementById('empty-history-message');
  var navButtons = document.querySelectorAll('.nav-btn');
  var toast = document.getElementById('toast');
  var previousRecordBox = document.getElementById('previous-record');
  var previousRecordTitle = document.getElementById('previous-record-title');
  var previousRecordSets = document.getElementById('previous-record-sets');
  var copyPreviousBtn = document.getElementById('copy-previous-btn');
  var noPreviousMessage = document.getElementById('no-previous-message');

  var backupStatus = document.getElementById('backup-status');
  var backupStatusText = document.getElementById('backup-status-text');
  var backupStatusHint = document.getElementById('backup-status-hint');
  var BACKUP_WARNING_DAYS = 7; // この日数以上バックアップしていなければ注意を出す
  var invalidWarning = document.getElementById('invalid-warning');
  var invalidWarningTitle = document.getElementById('invalid-warning-title');
  var invalidDownloadBtn = document.getElementById('invalid-download-btn');
  var brokenWarning = document.getElementById('broken-warning');
  var brokenBackupList = document.getElementById('broken-backup-list');
  var importBtn = document.getElementById('import-btn');
  var importFileInput = document.getElementById('import-file-input');

  // 分析画面の要素
  var analytics = window.RepLogAnalytics;
  var analysisControls = document.getElementById('analysis-controls');
  var analysisExerciseSelect = document.getElementById('analysis-exercise-select');
  var metricButtons = document.querySelectorAll('.segmented-btn[data-metric]');
  var analysisWeightField = document.getElementById('analysis-weight-field');
  var analysisWeightSelect = document.getElementById('analysis-weight-select');
  var analysisMessage = document.getElementById('analysis-message');
  var analysisResult = document.getElementById('analysis-result');
  var chartTitle = document.getElementById('chart-title');
  var chartCanvas = document.getElementById('analysis-chart');
  var chartNote = document.getElementById('chart-note');
  var analysisValueHeader = document.getElementById('analysis-value-header');
  var analysisTableBody = document.getElementById('analysis-table-body');

  // ---------- 分析画面の選択状態 ----------
  // weight: undefined = 種目に合わせて自動で選ぶ / null = すべての重量 / 数値 = その重量
  var analysisState = { exercise: null, metric: 'maxWeight', weight: undefined };
  var ALL_WEIGHTS_VALUE = 'all';
  var chartInstance = null; // 今表示している Chart.js のグラフ

  // ---------- 今表示している「前回の記録」 ----------
  // { name: 種目名, beforeDate: 探したときの日付, date: 前回の日付, sets: [...] } または null
  var previousRecord = null;
  // 前回記録を探すたびに増える番号。古い検索結果で表示を上書きしないために使う
  var previousRequestId = 0;

  // ---------- 入力中のデータ（まだ保存していないもの） ----------
  // exercises: [{ name: 'ベンチプレス', sets: [{ weight: '60', reps: '10' }] }]
  // 入力欄の値は文字列のまま持ち、保存するときに数値へ変換します。
  var draft = { exercises: [] };

  // 履歴の記録を編集中なら、その記録のID。新しく記録しているときは null
  var editingWorkoutId = null;

  // ---------- 種目名 ----------
  var ExerciseName = window.RepLogExerciseName; // 種目名のルール（exercise-name.js）
  // 記録から集めた種目名（定番の種目にないもの・最近やった順）
  var recordedExerciseNames = [];

  // =========================================================
  // 小さな便利関数
  // =========================================================

  // 端末の現地時間で今日の日付を "YYYY-MM-DD" にする
  // （toISOString() は世界標準時になり、日本の朝9時前は前日になってしまうため使わない）
  function todayString() {
    return todayStringOf(new Date());
  }

  // 指定した日時を、端末の現地時間で "YYYY-MM-DD" にする
  function todayStringOf(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  // "2026-11-09" → "2026年11月9日（月）"
  function formatDateJa(dateString) {
    var parts = dateString.split('-').map(Number);
    var d = new Date(parts[0], parts[1] - 1, parts[2]);
    var weekdays = ['日', '月', '火', '水', '木', '金', '土'];
    return parts[0] + '年' + parts[1] + '月' + parts[2] + '日（' + weekdays[d.getDay()] + '）';
  }

  // 要素を作る関数。textContent を使うので、入力文字がHTMLとして解釈されない（安全）
  function el(tag, options, children) {
    var node = document.createElement(tag);
    options = options || {};
    if (options.className) node.className = options.className;
    if (options.text !== undefined) node.textContent = options.text;
    if (options.attrs) {
      Object.keys(options.attrs).forEach(function (key) {
        node.setAttribute(key, options.attrs[key]);
      });
    }
    (children || []).forEach(function (child) {
      node.appendChild(child);
    });
    return node;
  }

  var toastTimer = null;
  function showToast(message, isError) {
    toast.textContent = message;
    toast.classList.toggle('is-error', !!isError);
    toast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toast.classList.remove('is-visible');
    }, 2500);
  }

  // =========================================================
  // 記録画面
  // =========================================================

  // 種目の選択欄を作る
  //   定番の種目 → 記録した種目（定番にないもの・最近やった順）→ その他
  // 作り直しても、選んでいた種目はそのまま選ばれた状態にする
  function renderExerciseOptions() {
    var selected = exerciseSelect.value;
    exerciseSelect.innerHTML = '';

    function toOption(name) {
      return el('option', { text: name, attrs: { value: name } });
    }
    exerciseSelect.appendChild(el('optgroup', { attrs: { label: '定番の種目' } }, EXERCISES.map(toOption)));
    if (recordedExerciseNames.length > 0) {
      exerciseSelect.appendChild(
        el('optgroup', { attrs: { label: '記録した種目' } }, recordedExerciseNames.map(toOption))
      );
    }
    exerciseSelect.appendChild(
      el('option', { text: '＋ その他（自分で入力）', attrs: { value: CUSTOM_OPTION_VALUE } })
    );

    var stillExists = Array.prototype.some.call(exerciseSelect.options, function (option) {
      return option.value === selected;
    });
    exerciseSelect.value = stillExists ? selected : EXERCISES[0];
  }

  // 保存済みの記録から種目名を集めて、選択欄を更新する
  async function refreshExerciseOptions() {
    var workouts;
    try {
      workouts = await storage.getWorkouts();
    } catch (error) {
      console.error(error);
      return; // 読めなくても定番の種目だけで使えるようにする
    }
    // 定番と同じ種目（空白の違いだけのものも含む）は「記録した種目」に出さない
    recordedExerciseNames = analytics.getExerciseNames(workouts, EXERCISES).filter(function (name) {
      return !EXERCISES.some(function (preset) {
        return ExerciseName.isSame(preset, name);
      });
    });
    renderExerciseOptions();
  }

  // 「その他」で入力された名前を整える。
  // すでに選択肢にある種目と空白だけが違う場合は、その種目の名前に合わせる
  function resolveExerciseName(rawName) {
    var name = ExerciseName.toDisplayName(rawName);
    if (!name) return '';
    var known = EXERCISES.concat(recordedExerciseNames);
    for (var i = 0; i < known.length; i++) {
      if (ExerciseName.isSame(known[i], name)) return known[i];
    }
    return name;
  }

  // 入力中の種目一覧を描き直す
  function renderDraft() {
    exerciseList.innerHTML = '';
    emptyDraftMessage.hidden = draft.exercises.length > 0;

    draft.exercises.forEach(function (exercise, exIndex) {
      var card = el('div', { className: 'exercise-card', attrs: { 'data-ex-index': exIndex } });

      card.appendChild(
        el('div', { className: 'card-head' }, [
          el('h2', { className: 'card-title', text: exercise.name }),
          el('button', {
            className: 'btn btn-small',
            text: '種目を削除',
            attrs: { type: 'button', 'data-action': 'remove-exercise' }
          })
        ])
      );

      if (exercise.sets.length > 0) {
        card.appendChild(
          el('div', { className: 'set-grid set-header' }, [
            el('span', { text: 'セット', attrs: { style: 'text-align:center' } }),
            el('span', { text: '重量 (kg)', attrs: { style: 'text-align:center' } }),
            el('span', { text: '回数', attrs: { style: 'text-align:center' } }),
            el('span')
          ])
        );
      }

      exercise.sets.forEach(function (set, setIndex) {
        var weightInput = el('input', {
          className: 'set-input',
          attrs: {
            type: 'number',
            inputmode: 'decimal',
            min: '0',
            step: '0.5',
            placeholder: '自重',
            'data-field': 'weight',
            'aria-label': exercise.name + ' ' + (setIndex + 1) + 'セット目の重量'
          }
        });
        weightInput.value = set.weight;

        var repsInput = el('input', {
          className: 'set-input',
          attrs: {
            type: 'number',
            inputmode: 'numeric',
            min: '0',
            step: '1',
            placeholder: '0',
            'data-field': 'reps',
            'aria-label': exercise.name + ' ' + (setIndex + 1) + 'セット目の回数'
          }
        });
        repsInput.value = set.reps;

        card.appendChild(
          el('div', { className: 'set-grid set-row', attrs: { 'data-set-index': setIndex } }, [
            el('span', { className: 'set-no', text: String(setIndex + 1) }),
            weightInput,
            repsInput,
            el('button', {
              className: 'set-remove-btn',
              text: '×',
              attrs: {
                type: 'button',
                'data-action': 'remove-set',
                'aria-label': (setIndex + 1) + 'セット目を削除'
              }
            })
          ])
        );
      });

      card.appendChild(
        el('button', {
          className: 'btn btn-secondary btn-block add-set-btn',
          text: '＋ セット追加',
          attrs: { type: 'button', 'data-action': 'add-set' }
        })
      );

      exerciseList.appendChild(card);
    });
  }

  function handleExerciseSelectChange() {
    var isCustom = exerciseSelect.value === CUSTOM_OPTION_VALUE;
    customExerciseInput.hidden = !isCustom;
    if (isCustom) customExerciseInput.focus();
  }

  // 選択中の種目名を返す（「その他」のときは入力欄の文字）
  function getSelectedExerciseName() {
    if (exerciseSelect.value === CUSTOM_OPTION_VALUE) {
      return resolveExerciseName(customExerciseInput.value);
    }
    return exerciseSelect.value;
  }

  // 入力中の一覧の最後に種目カードを1つ追加する（他のカードには触らない）
  function addExerciseToDraft(name, sets) {
    draft.exercises.push({ name: name, sets: sets });
    renderDraft();
    // 追加した種目カードへスクロール
    var cards = exerciseList.querySelectorAll('.exercise-card');
    var lastCard = cards[cards.length - 1];
    if (lastCard) lastCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function handleAddExercise() {
    var name = getSelectedExerciseName();
    if (!name) {
      showToast('種目名を入力してください', true);
      customExerciseInput.focus();
      return;
    }
    if (exerciseSelect.value === CUSTOM_OPTION_VALUE) {
      customExerciseInput.value = '';
      updatePreviousRecord();
    }
    addExerciseToDraft(name, [{ weight: '', reps: '' }]);
  }

  // ---------- 前回の記録 ----------

  // 選択中の種目・日付で前回記録を探して表示する
  async function updatePreviousRecord() {
    var requestId = ++previousRequestId;
    var name = getSelectedExerciseName();
    var date = dateInput.value;
    var record = null;

    if (name && date) {
      try {
        record = await storage.getLatestExerciseRecord(name, date);
      } catch (error) {
        console.error(error);
      }
    }

    // 待っている間に種目や日付が変わっていたら、この結果は使わない
    if (requestId !== previousRequestId) return;

    previousRecord = record
      ? { name: name, beforeDate: date, date: record.date, sets: record.sets }
      : null;
    renderPreviousRecord(Boolean(name && date));
  }

  function renderPreviousRecord(hasTarget) {
    previousRecordSets.innerHTML = '';
    previousRecordBox.hidden = !previousRecord;
    // 種目と日付が決まっていて記録がないときだけ「記録なし」を表示
    noPreviousMessage.hidden = !hasTarget || Boolean(previousRecord);
    if (!previousRecord) return;

    previousRecordTitle.textContent = '前回の記録（' + formatDateJa(previousRecord.date) + '）';
    previousRecord.sets.forEach(function (set, i) {
      previousRecordSets.appendChild(el('li', { text: formatSet(set, i) }));
    });
  }

  function handleCopyPrevious() {
    // 表示中の前回記録が、今選んでいる種目・日付のものか念のため確認
    if (
      !previousRecord ||
      previousRecord.name !== getSelectedExerciseName() ||
      previousRecord.beforeDate !== dateInput.value
    ) {
      return;
    }
    // 入力欄は文字列で扱うので変換する。重量0（自重）は空欄にする（保存時に0として扱われる）
    var sets = previousRecord.sets.map(function (set) {
      return {
        weight: set.weight === 0 ? '' : String(set.weight),
        reps: String(set.reps)
      };
    });
    addExerciseToDraft(previousRecord.name, sets);
    showToast('前回の記録をコピーしました');
  }

  // 種目カード内のボタン（セット追加・削除、種目削除）をまとめて処理
  function handleExerciseListClick(event) {
    var button = event.target.closest('button[data-action]');
    if (!button) return;
    var card = button.closest('.exercise-card');
    var exIndex = Number(card.getAttribute('data-ex-index'));
    var exercise = draft.exercises[exIndex];
    var action = button.getAttribute('data-action');

    if (action === 'add-set') {
      // 前のセットの値をコピーしておくと、同じ重量で続けるとき入力が楽
      var last = exercise.sets[exercise.sets.length - 1];
      exercise.sets.push(last ? { weight: last.weight, reps: last.reps } : { weight: '', reps: '' });
      renderDraft();
    } else if (action === 'remove-set') {
      var setIndex = Number(button.closest('.set-row').getAttribute('data-set-index'));
      exercise.sets.splice(setIndex, 1);
      renderDraft();
    } else if (action === 'remove-exercise') {
      if (confirm('「' + exercise.name + '」を削除しますか？')) {
        draft.exercises.splice(exIndex, 1);
        renderDraft();
      }
    }
  }

  // 重量・回数の入力を draft に反映
  function handleExerciseListInput(event) {
    var input = event.target;
    var field = input.getAttribute('data-field');
    if (!field) return;
    var exIndex = Number(input.closest('.exercise-card').getAttribute('data-ex-index'));
    var setIndex = Number(input.closest('.set-row').getAttribute('data-set-index'));
    draft.exercises[exIndex].sets[setIndex][field] = input.value;
  }

  // 入力内容をチェックして、保存用のデータに変換する
  // 戻り値: { ok: true, exercises } または { ok: false, message }
  function buildWorkoutFromDraft() {
    var exercises = [];

    for (var i = 0; i < draft.exercises.length; i++) {
      var exercise = draft.exercises[i];
      var sets = [];

      for (var j = 0; j < exercise.sets.length; j++) {
        var weightText = String(exercise.sets[j].weight).trim();
        var repsText = String(exercise.sets[j].reps).trim();

        // 重量も回数も空のセットは無視する
        if (weightText === '' && repsText === '') continue;

        var label = exercise.name + 'の' + (j + 1) + 'セット目';
        var weight = weightText === '' ? 0 : Number(weightText); // 空なら0（自重）
        var reps = Number(repsText);

        if (repsText === '') return { ok: false, message: label + 'の回数を入力してください' };
        if (!Number.isFinite(weight) || weight < 0) return { ok: false, message: label + 'の重量が正しくありません' };
        if (!Number.isInteger(reps) || reps <= 0) return { ok: false, message: label + 'の回数は1以上の整数にしてください' };

        sets.push({ weight: weight, reps: reps });
      }

      if (sets.length > 0) exercises.push({ name: exercise.name, sets: sets });
    }

    if (exercises.length === 0) {
      var message = '回数を入力したセットがありません';
      if (editingWorkoutId) message += '（記録を消す場合は履歴の「削除」を使ってください）';
      return { ok: false, message: message };
    }
    return { ok: true, exercises: exercises };
  }

  async function handleSave() {
    if (!dateInput.value) {
      showToast('日付を選んでください', true);
      return;
    }
    var result = buildWorkoutFromDraft();
    if (!result.ok) {
      showToast(result.message, true);
      return;
    }

    saveBtn.disabled = true;
    try {
      var workout = { date: dateInput.value, exercises: result.exercises };
      if (editingWorkoutId) {
        // 編集中：元の記録を上書きする
        await storage.updateWorkout(editingWorkoutId, workout);
        exitEditMode();
        showToast('変更を保存しました');
      } else {
        // 新しい記録として保存する
        await storage.addWorkout(workout);
        draft = { exercises: [] };
        renderDraft();
        showToast('保存しました');
      }
      await showView('history');
    } catch (error) {
      console.error(error);
      showToast('保存に失敗しました：' + error.message, true);
    } finally {
      saveBtn.disabled = false;
    }
  }

  // =========================================================
  // 履歴画面
  // =========================================================

  function formatSet(set, index) {
    var weightText = set.weight === 0 ? '自重' : set.weight + 'kg';
    return (index + 1) + 'セット目：' + weightText + ' × ' + set.reps + '回';
  }

  async function renderHistory() {
    historyList.innerHTML = '';
    var workouts;
    try {
      workouts = await storage.getWorkouts(); // 壊れたデータがあれば、ここで退避される
    } catch (error) {
      console.error(error);
      showToast('履歴の読み込みに失敗しました：' + error.message, true);
      await renderBrokenWarning();
      return;
    }
    // 体重記録の件数（バックアップの注意表示に使う）。読めなくても履歴の表示は続ける
    var weightCount = 0;
    try {
      weightCount = (await storage.getBodyWeights()).length; // 壊れていれば、ここで退避される
    } catch (error) {
      console.error(error);
    }
    await renderBrokenWarning();
    var invalidCount = await renderInvalidWarning();
    await renderBackupStatus(workouts.length + invalidCount + weightCount);

    emptyHistoryMessage.hidden = workouts.length > 0;

    await renderCalendar(workouts); // カレンダーも同じ記録から作る（別に保存はしない）

    workouts.forEach(function (workout) {
      historyList.appendChild(buildWorkoutCard(workout, true));
    });
  }

  // 1日分の記録カードを作る（履歴の一覧と、カレンダーで日付を選んだときの表示で共通）
  // withActions: true なら「編集」「削除」ボタンを付ける
  function buildWorkoutCard(workout, withActions) {
    var totalSets = workout.exercises.reduce(function (sum, ex) {
      return sum + ex.sets.length;
    }, 0);

    var card = el('article', { className: 'history-card' }, [
      el('div', { className: 'card-head' }, [
        el('div', {}, [
          el('h2', { className: 'history-date', text: formatDateJa(workout.date) }),
          el('div', {
            className: 'history-summary',
            text: workout.exercises.length + '種目 / 合計' + totalSets + 'セット'
          })
        ]),
        withActions ? el('div', { className: 'card-actions' }, [
          el('button', {
            className: 'btn btn-small',
            text: '編集',
            attrs: { type: 'button', 'data-action': 'edit-workout', 'data-id': workout.id }
          }),
          el('button', {
            className: 'btn btn-small',
            text: '削除',
            attrs: { type: 'button', 'data-action': 'delete-workout', 'data-id': workout.id }
          })
        ]) : el('div')
      ])
    ]);

    workout.exercises.forEach(function (exercise) {
      card.appendChild(
        el('div', { className: 'history-exercise' }, [
          el('h3', { className: 'history-exercise-name', text: exercise.name }),
          el(
            'ul',
            { className: 'history-sets' },
            exercise.sets.map(function (set, i) {
              return el('li', { text: formatSet(set, i) });
            })
          )
        ])
      );
    });
    return card;
  }

  // =========================================================
  // トレーニングカレンダー（履歴画面の上部）
  // ---------------------------------------------------------
  // ・筋トレ記録（storage.getWorkouts の結果）から毎回作る。カレンダー用のデータは保存しない
  // ・計算は calendar.js が担当。ここでは表示とボタン操作だけを行う
  // ・保存するのは「週の目標回数」だけ（storage.getWeeklyGoal / setWeeklyGoal）
  // =========================================================

  var calendarLogic = window.RepLogCalendar;
  var calendarTitle = document.getElementById('calendar-title');
  var calendarMonthCount = document.getElementById('calendar-month-count');
  var calendarGrid = document.getElementById('calendar-grid');
  var calendarPrevBtn = document.getElementById('calendar-prev-btn');
  var calendarNextBtn = document.getElementById('calendar-next-btn');
  var weeklyGoalValue = document.getElementById('weekly-goal-value');
  var weeklyGoalMinusBtn = document.getElementById('weekly-goal-minus-btn');
  var weeklyGoalPlusBtn = document.getElementById('weekly-goal-plus-btn');
  var calendarThisWeek = document.getElementById('calendar-this-week');
  var calendarDetailTitle = document.getElementById('calendar-detail-title');
  var calendarDetailList = document.getElementById('calendar-detail-list');
  var WEEKDAY_LABELS = ['月', '火', '水', '木', '金', '土', '日'];
  var WEEKLY_GOAL_MIN = 1;
  var WEEKLY_GOAL_MAX = 7;

  // 表示している月・選んでいる日・カレンダーの元になる記録・週の目標
  var calendarState = {
    year: Number(todayString().slice(0, 4)),   // 最初は今月（端末の現地時間＝日本時間で判定）
    month: Number(todayString().slice(5, 7)),
    selectedDate: null,
    workouts: [],
    goal: 4
  };

  // 記録を受け取ってカレンダーを表示する（履歴画面を表示するたびに呼ばれる）
  async function renderCalendar(workouts) {
    calendarState.workouts = workouts;
    try {
      calendarState.goal = await storage.getWeeklyGoal();
    } catch (error) {
      console.error(error);
    }
    drawCalendar();
  }

  function drawCalendar() {
    var s = calendarState;
    var today = todayString();
    var trainingDates = calendarLogic.getTrainingDates(s.workouts);
    var month = calendarLogic.buildMonth(s.year, s.month, trainingDates);

    // --- 見出しと月間の実施日数 ---
    calendarTitle.textContent = s.year + '年' + s.month + '月';
    calendarMonthCount.innerHTML = '';
    calendarMonthCount.appendChild(document.createTextNode('この月のトレーニング '));
    calendarMonthCount.appendChild(el('strong', { text: String(month.trainingDaysInMonth) }));
    calendarMonthCount.appendChild(document.createTextNode(' 日'));

    // --- カレンダー本体（曜日の見出し → 週ごとの行） ---
    calendarGrid.innerHTML = '';
    WEEKDAY_LABELS.concat(['週']).forEach(function (label) {
      calendarGrid.appendChild(el('div', { className: 'calendar-weekday', text: label }));
    });
    month.weeks.forEach(function (week) {
      week.days.forEach(function (day) {
        var classes = ['calendar-day'];
        if (!day.inMonth) classes.push('is-outside');
        if (day.trained) classes.push('is-trained');
        if (day.date === today) classes.push('is-today');
        if (day.date === s.selectedDate) classes.push('is-selected');
        calendarGrid.appendChild(el('button', {
          className: classes.join(' '),
          text: String(day.day),
          attrs: {
            type: 'button',
            'data-date': day.date,
            'aria-pressed': String(day.date === s.selectedDate),
            'aria-label': formatDateJa(day.date) + (day.trained ? ' トレーニングあり' : '')
          }
        }));
      });
      // 週の回数（実施日数／目標）。目標に届かなくても「失敗」の表示はしない
      var achieved = week.trainingDays >= s.goal;
      calendarGrid.appendChild(el('div', {
        className: 'calendar-week-count' + (achieved ? ' is-achieved' : ''),
        text: week.trainingDays + '/' + s.goal,
        attrs: { 'aria-label': 'この週 ' + week.trainingDays + '回／目標' + s.goal + '回' + (achieved ? ' 達成' : '') }
      }));
    });

    // --- 週の目標と今週の達成状況 ---
    weeklyGoalValue.textContent = s.goal + '回';
    weeklyGoalMinusBtn.disabled = s.goal <= WEEKLY_GOAL_MIN;
    weeklyGoalPlusBtn.disabled = s.goal >= WEEKLY_GOAL_MAX;
    var dateUtil = window.RepLogWeightAnalytics;
    var weekStart = dateUtil.getWeekStart(today);
    var thisWeekCount = calendarLogic.countTrainingDaysInWeek(trainingDates, today);
    calendarThisWeek.textContent =
      '今週（' + formatDateShort(weekStart) + '〜' + formatDateShort(dateUtil.addDays(weekStart, 6)) + '）：' +
      thisWeekCount + '回 / 目標' + s.goal + '回' + (thisWeekCount >= s.goal ? '　目標達成！' : '');

    drawCalendarDetail();
  }

  // 選んだ日の記録を表示する（履歴と同じカード。確認用なので編集・削除ボタンは付けない）
  function drawCalendarDetail() {
    var date = calendarState.selectedDate;
    calendarDetailList.innerHTML = '';
    if (!date) {
      calendarDetailTitle.textContent = '日付をタップすると、その日の記録を表示します';
      return;
    }
    var records = calendarState.workouts.filter(function (w) { return w.date === date; });
    calendarDetailTitle.textContent = records.length > 0
      ? formatDateJa(date) + 'の記録（' + records.length + '件）'
      : formatDateJa(date) + '：トレーニングの記録はありません';
    records.forEach(function (workout) {
      calendarDetailList.appendChild(buildWorkoutCard(workout, false));
    });
  }

  function handleCalendarDayClick(event) {
    var button = event.target.closest('button[data-date]');
    if (!button) return;
    calendarState.selectedDate = button.getAttribute('data-date');
    drawCalendar();
    // スマホでは詳細がカレンダーの下にあるので、見える位置まで少しだけ動かす
    if (calendarDetailTitle.scrollIntoView) {
      calendarDetailTitle.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  function handleCalendarMonthChange(delta) {
    var next = calendarLogic.shiftMonth(calendarState.year, calendarState.month, delta);
    calendarState.year = next.year;
    calendarState.month = next.month;
    calendarState.selectedDate = null; // 月を変えたら選択は解除
    drawCalendar();
  }

  async function handleWeeklyGoalChange(delta) {
    var goal = calendarState.goal + delta;
    if (goal < WEEKLY_GOAL_MIN || goal > WEEKLY_GOAL_MAX) return;
    try {
      calendarState.goal = await storage.setWeeklyGoal(goal);
      drawCalendar();
    } catch (error) {
      console.error(error);
      showToast('目標を保存できませんでした：' + error.message, true);
    }
  }

  // 履歴カードのボタン（編集・削除）をまとめて処理
  async function handleHistoryClick(event) {
    var button = event.target.closest('button[data-action]');
    if (!button) return;
    var id = button.getAttribute('data-id');
    var action = button.getAttribute('data-action');

    if (action === 'edit-workout') {
      await startEdit(id);
      return;
    }
    if (action !== 'delete-workout') return;

    if (!confirm('この日の記録を削除しますか？\n（元に戻せません）')) return;
    try {
      await storage.deleteWorkout(id);
      // 編集中の記録を削除したら、編集も終了する
      if (id === editingWorkoutId) exitEditMode();
      showToast('削除しました');
      await renderHistory();
    } catch (error) {
      console.error(error);
      showToast('削除に失敗しました', true);
    }
  }

  // ---------- 履歴の編集 ----------

  // 記録を入力欄に読み込んで、編集を始める
  async function startEdit(id) {
    if (editingWorkoutId === id) {
      await showView('record'); // すでに編集中ならそのまま記録画面へ
      return;
    }
    // 新しい記録の入力途中、または別の記録を編集中なら、消えてよいか確認する
    if (draft.exercises.length > 0 &&
        !confirm('入力中の内容は消えます。\nこの記録の編集を始めますか？')) {
      return;
    }
    var workouts;
    try {
      workouts = await storage.getWorkouts();
    } catch (error) {
      console.error(error);
      showToast('記録の読み込みに失敗しました', true);
      return;
    }
    var workout = workouts.filter(function (w) { return w.id === id; })[0];
    if (!workout) {
      showToast('記録が見つかりません', true);
      return;
    }

    // 保存済みの記録（数値）を、入力欄用の文字列に変換して読み込む
    // 重量0（自重）は空欄にする（保存時は0として扱われる）
    draft = {
      exercises: workout.exercises.map(function (exercise) {
        return {
          name: exercise.name,
          sets: exercise.sets.map(function (set) {
            return { weight: set.weight === 0 ? '' : String(set.weight), reps: String(set.reps) };
          })
        };
      })
    };
    dateInput.value = workout.date;
    editingWorkoutId = id;
    renderEditMode();
    renderDraft();
    await showView('record');
    showToast(formatDateJa(workout.date) + 'の記録を編集します');
  }

  // 編集を終えて、新しい記録を入力する状態に戻す
  function exitEditMode() {
    editingWorkoutId = null;
    draft = { exercises: [] };
    dateInput.value = todayString();
    renderEditMode();
    renderDraft();
  }

  // 編集中かどうかに合わせて、帯と保存ボタンの文字を切り替える
  function renderEditMode() {
    var editing = Boolean(editingWorkoutId);
    editBanner.hidden = !editing;
    if (editing) {
      editBannerText.textContent = '履歴の記録を編集中';
    }
    saveBtn.textContent = editing ? SAVE_LABEL_EDIT : SAVE_LABEL_NEW;
  }

  async function handleCancelEdit() {
    if (!confirm('編集をやめますか？\n（変更は保存されません）')) return;
    exitEditMode();
    await updatePreviousRecord();
    showToast('編集をやめました');
  }

  // 文字データをファイルとしてダウンロードさせる（エクスポートと壊れたデータの保存で共通）
  function downloadFile(fileName, text, mimeType) {
    var blob = new Blob([text], { type: mimeType });
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
  }

  // ---------- 壊れたデータの警告 ----------

  // "2026-12-30T04:45:12.345Z" → "2026年12月30日 13:45:12"（端末の現地時間）
  function formatDateTimeJa(isoString) {
    var d = new Date(isoString);
    return d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日 ' +
      pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
  }

  // ファイル名用 "20261230-134512"
  function formatDateTimeForFile(isoString) {
    var d = new Date(isoString);
    return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '-' +
      pad2(d.getHours()) + pad2(d.getMinutes()) + pad2(d.getSeconds());
  }

  // 退避データがあれば、履歴画面の上に警告と「ファイルに保存」ボタンを出す
  async function renderBrokenWarning() {
    var backups = [];
    try {
      backups = await storage.getBrokenBackups();
    } catch (error) {
      console.error(error);
    }
    brokenBackupList.innerHTML = '';
    brokenWarning.hidden = backups.length === 0;

    backups.forEach(function (backup, index) {
      var when = backup.savedAt ? formatDateTimeJa(backup.savedAt) : '日時不明';
      var length = backup.content === null ? 0 : backup.content.length;
      brokenBackupList.appendChild(
        el('div', { className: 'broken-item' }, [
          el('p', {
            className: 'broken-item-info',
            text: '退避データ' + (index + 1) + '：' + when + '（' + length.toLocaleString('ja-JP') + '文字）'
          }),
          el('button', {
            className: 'btn btn-secondary btn-block',
            text: 'ファイルに保存',
            attrs: { type: 'button', 'data-key': backup.key }
          })
        ])
      );
    });
  }

  // 退避データを、保存されていた文字そのままのテキストファイルとしてダウンロードする
  async function handleBrokenBackupClick(event) {
    var button = event.target.closest('button[data-key]');
    if (!button) return;
    try {
      var key = button.getAttribute('data-key');
      var backup = (await storage.getBrokenBackups()).filter(function (b) { return b.key === key; })[0];
      if (!backup || backup.content === null) {
        showToast('退避データが見つかりません', true);
        return;
      }
      var stamp = backup.savedAt ? formatDateTimeForFile(backup.savedAt) : 'unknown';
      downloadFile('replog-broken-' + stamp + '.txt', backup.content, 'text/plain;charset=utf-8');
      showToast('退避データをファイルに保存しました');
    } catch (error) {
      console.error(error);
      showToast('ファイルに保存できませんでした', true);
    }
  }

  // ---------- 表示できない（形式が正しくない）記録 ----------

  // 表示できない記録があれば、履歴画面に件数と「ファイルに保存」ボタンを出す
  async function renderInvalidWarning() {
    var invalid = [];
    try {
      invalid = await storage.getInvalidWorkouts();
    } catch (error) {
      console.error(error);
    }
    invalidWarning.hidden = invalid.length === 0;
    invalidWarningTitle.textContent = '注意：表示できない記録が' + invalid.length + '件あります';
    return invalid.length;
  }

  // 表示できない記録を、保存されている形のままJSONファイルとしてダウンロードする
  async function handleInvalidDownload() {
    try {
      var invalid = await storage.getInvalidWorkouts();
      if (invalid.length === 0) {
        showToast('表示できない記録はありません', true);
        return;
      }
      var now = new Date().toISOString();
      var file = {
        app: 'RepLog',
        type: 'invalid-workouts',
        note: '形式が正しくないため、アプリで表示できなかった記録です（保存されていた形のまま）',
        savedAt: now,
        invalidWorkouts: invalid
      };
      downloadFile('replog-invalid-' + formatDateTimeForFile(now) + '.json', JSON.stringify(file, null, 2), 'application/json');
      showToast('表示できない記録' + invalid.length + '件をファイルに保存しました');
    } catch (error) {
      console.error(error);
      showToast('ファイルに保存できませんでした', true);
    }
  }

  // ---------- 最終バックアップ日 ----------

  // 指定した日時から今日まで、カレンダー上で何日たったか（端末の現地時間で数える）
  // 例：昨日の23時 → 1、今日の朝 → 0
  function daysSince(isoString, now) {
    var then = new Date(isoString);
    now = now || new Date();
    var thenDay = new Date(then.getFullYear(), then.getMonth(), then.getDate());
    var today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    var days = Math.round((today - thenDay) / (24 * 60 * 60 * 1000));
    return days < 0 ? 0 : days; // 端末の時計が戻った場合などは「今日」扱い
  }

  // 履歴画面に最終バックアップ日を表示する
  // workoutCount：記録の件数（記録が0件で、まだバックアップしていなければ表示しない）
  async function renderBackupStatus(workoutCount) {
    var lastBackupAt = null;
    try {
      lastBackupAt = await storage.getLastBackupAt();
    } catch (error) {
      console.error(error);
    }

    if (!lastBackupAt && workoutCount === 0) {
      backupStatus.hidden = true;
      return;
    }

    var text;
    var hint = '';
    var warning = false;
    if (!lastBackupAt) {
      text = '最終バックアップ：まだバックアップしていません';
      hint = '「記録をJSONでエクスポート」でファイルに保存しておくと安心です。';
      warning = true;
    } else {
      var days = daysSince(lastBackupAt);
      var ago = days === 0 ? '今日' : days === 1 ? '昨日' : days + '日前';
      text = '最終バックアップ：' + formatDateJa(todayStringOf(new Date(lastBackupAt))) + '（' + ago + '）';
      if (days >= BACKUP_WARNING_DAYS) {
        hint = BACKUP_WARNING_DAYS + '日以上バックアップしていません。「記録をJSONでエクスポート」で保存してください。';
        warning = true;
      }
    }

    backupStatusText.textContent = text;
    backupStatusHint.textContent = hint;
    backupStatusHint.hidden = !hint;
    backupStatus.classList.toggle('is-warning', warning);
    backupStatus.hidden = false;
  }

  // JSONファイルとしてダウンロードさせる
  async function handleExport() {
    try {
      var data = await storage.exportData();
      var invalidCount = (data.invalidWorkouts ? data.invalidWorkouts.length : 0) +
        (data.invalidBodyWeights ? data.invalidBodyWeights.length : 0);
      var weightCount = data.bodyWeights.length;
      if (data.workouts.length === 0 && weightCount === 0 && invalidCount === 0) {
        showToast('エクスポートする記録がありません', true);
        return;
      }
      var json = JSON.stringify(data, null, 2);
      downloadFile('replog-' + todayString() + '.json', json, 'application/json');
      // 体重記録がないときは、以前と同じ文言にする
      var what = weightCount > 0
        ? '筋トレ' + data.workouts.length + '件・体重' + weightCount + '件の記録'
        : data.workouts.length + '件の記録';
      showToast(
        what + 'をエクスポートしました' +
        (invalidCount ? '（表示できない記録' + invalidCount + '件も別の欄に保存）' : '')
      );
      // バックアップした日時を記録して表示を更新（失敗してもエクスポート自体は完了している）
      try {
        await storage.setLastBackupAt();
        await renderBackupStatus(data.workouts.length + weightCount + invalidCount);
      } catch (backupError) {
        console.error(backupError);
      }
    } catch (error) {
      console.error(error);
      showToast('エクスポートに失敗しました', true);
    }
  }

  // 読み込み結果のお知らせ文を作る
  // 例：「筋トレ2件・体重5件を追加しました（重複3件はスキップ・同じ日の体重1件は今の値を残しました）」
  function importResultMessage(result, hasWeights) {
    var w = result.workouts;
    var b = result.bodyWeights;
    var skipped = w.skipped + b.skipped;
    var notes = [];
    if (skipped) notes.push('重複' + skipped + '件はスキップ');
    if (b.conflicts) notes.push('同じ日の体重' + b.conflicts + '件は今の値を残しました');
    var what = hasWeights ? '筋トレ' + w.added + '件・体重' + b.added + '件' : w.added + '件';
    return what + 'を追加しました' + (notes.length ? '（' + notes.join('・') + '）' : '');
  }

  // JSONファイルを選んで記録を取り込む（今ある記録は消さずに追加）
  async function handleImportFile() {
    var file = importFileInput.files[0];
    if (!file) return;
    try {
      var json;
      try {
        json = JSON.parse(await file.text());
      } catch (parseError) {
        showToast('JSONファイルとして読み込めませんでした', true);
        return;
      }
      var list = Array.isArray(json) ? json : json && json.workouts;
      var count = Array.isArray(list) ? list.length : 0;
      var weights = json && !Array.isArray(json) && Array.isArray(json.bodyWeights) ? json.bodyWeights : [];
      var hasWeights = weights.length > 0;
      // 体重記録が入っていないファイルなら、以前と同じ文言にする
      var confirmText = hasWeights
        ? '「' + file.name + '」の筋トレ記録' + count + '件・体重' + weights.length + '件を読み込みます。\n' +
          '今ある記録は消えずに、追加されます。\n' +
          '（同じ内容の記録はスキップします。同じ日の体重がすでにある場合は、今の値を残します）'
        : '「' + file.name + '」の記録' + count + '件を読み込みます。\n' +
          '今ある記録は消えずに、追加されます。\n（同じ内容の記録はスキップします）';
      if (!confirm(confirmText)) {
        return;
      }
      var result = await storage.importBackup(json);
      showToast(importResultMessage(result, hasWeights));
      await renderHistory();
    } catch (error) {
      console.error(error);
      showToast('読み込めませんでした：' + error.message, true);
    } finally {
      importFileInput.value = ''; // 同じファイルをもう一度選べるように空にする
    }
  }

  // =========================================================
  // 分析画面（集計は analytics.js、ここでは表示だけを担当）
  // =========================================================

  function formatWeightLabel(weight) {
    return weight === 0 ? '自重（0kg）' : weight + 'kg';
  }

  // グラフ・表に出す値の文字
  function formatMetricValue(value, metric) {
    if (metric === 'maxWeight') return formatWeightLabel(value);
    if (metric === 'maxReps') return value + '回';
    return value.toLocaleString('ja-JP') + 'kg';
  }

  // グラフの横軸用の短い日付（年をまたぐ記録があるときは年も付ける）
  function formatDateShort(dateString, withYear) {
    var parts = dateString.split('-').map(Number);
    return (withYear ? parts[0] + '/' : '') + parts[1] + '/' + parts[2];
  }

  function setSelectOptions(select, options) {
    select.innerHTML = '';
    options.forEach(function (option) {
      select.appendChild(el('option', { text: option.text, attrs: { value: option.value } }));
    });
  }

  function showAnalysisMessage(message) {
    analysisMessage.textContent = message;
    analysisMessage.hidden = false;
    analysisResult.hidden = true;
  }

  async function renderAnalysis() {
    var workouts;
    try {
      workouts = await storage.getWorkouts();
    } catch (error) {
      console.error(error);
      showToast('記録の読み込みに失敗しました', true);
      return;
    }

    // --- 種目の選択肢（記録がある種目だけ） ---
    var names = analytics.getExerciseNames(workouts, EXERCISES);
    if (names.length === 0) {
      analysisControls.hidden = true;
      showAnalysisMessage('まだ記録がありません。「記録」タブでトレーニングを保存すると、ここに成長グラフが表示されます。');
      return;
    }
    analysisControls.hidden = false;
    if (names.indexOf(analysisState.exercise) === -1) {
      analysisState.exercise = names[0]; // 最近やった種目
      analysisState.weight = undefined;
    }
    setSelectOptions(analysisExerciseSelect, names.map(function (n) { return { value: n, text: n }; }));
    analysisExerciseSelect.value = analysisState.exercise;

    // --- 表示項目ボタン ---
    metricButtons.forEach(function (btn) {
      var active = btn.getAttribute('data-metric') === analysisState.metric;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    // --- 重量の選択肢（最大回数のときだけ表示） ---
    var weightOptions = analytics.getWeightOptions(workouts, analysisState.exercise);
    var weightValues = weightOptions.map(function (o) { return o.weight; });
    if (analysisState.weight === undefined ||
        (analysisState.weight !== null && weightValues.indexOf(analysisState.weight) === -1)) {
      analysisState.weight = analytics.getDefaultWeight(workouts, analysisState.exercise);
    }
    setSelectOptions(
      analysisWeightSelect,
      weightOptions
        .map(function (o) {
          return { value: String(o.weight), text: formatWeightLabel(o.weight) + '（' + o.count + 'セット）' };
        })
        .concat([{ value: ALL_WEIGHTS_VALUE, text: 'すべての重量' }])
    );
    analysisWeightSelect.value = analysisState.weight === null ? ALL_WEIGHTS_VALUE : String(analysisState.weight);
    analysisWeightField.hidden = analysisState.metric !== 'maxReps';

    // --- 集計（analytics.js） ---
    var series = analytics.buildSeries(workouts, analysisState.exercise, analysisState.metric, {
      weight: analysisState.metric === 'maxReps' ? analysisState.weight : null
    });
    if (series.length === 0) {
      showAnalysisMessage('この条件の記録はありません。');
      return;
    }
    analysisMessage.hidden = true;
    analysisResult.hidden = false;

    // --- タイトル ---
    var metricInfo = analytics.METRICS[analysisState.metric];
    var title = analysisState.exercise + '：' + metricInfo.label + '（' + metricInfo.unit + '）';
    if (analysisState.metric === 'maxReps') {
      title += analysisState.weight === null ? '・すべての重量' : '・' + formatWeightLabel(analysisState.weight);
    }
    chartTitle.textContent = title;

    // --- 表 ---
    analysisValueHeader.textContent = metricInfo.label;
    analysisTableBody.innerHTML = '';
    series.slice().reverse().forEach(function (point) {
      analysisTableBody.appendChild(
        el('tr', {}, [
          el('td', { text: formatDateJa(point.date) }),
          el('td', { text: formatMetricValue(point.value, analysisState.metric) }),
          el('td', { text: point.setCount + 'セット' })
        ])
      );
    });

    // --- 補足メッセージ ---
    var notes = [];
    if (series.length === 1) {
      notes.push('記録が1日分のため点が1つだけ表示されています。記録が増えると線でつながります。');
    }
    if (analysisState.metric === 'volume' && series.every(function (p) { return p.value === 0; })) {
      notes.push('自重のみの記録は体重を記録していないため、総負荷量が0kgになります。「最大回数」で成長を確認できます。');
    }
    var chartOk = drawChart(series, analysisState.metric);
    if (!chartOk) {
      notes.push('グラフ部品（Chart.js）を読み込めませんでした。インターネット接続を確認してください。下の一覧で数値は確認できます。');
    }
    chartNote.textContent = notes.join('\n');
    chartNote.hidden = notes.length === 0;
  }

  // Chart.js で折れ線グラフを描く。Chart.js が読み込めていなければ false を返す
  function drawChart(series, metric) {
    if (chartInstance) {
      chartInstance.destroy(); // 前のグラフを消してから描き直す
      chartInstance = null;
    }
    if (typeof window.Chart === 'undefined') {
      chartCanvas.hidden = true;
      return false;
    }
    chartCanvas.hidden = false;

    var years = series.map(function (p) { return p.date.slice(0, 4); });
    var withYear = years.some(function (y) { return y !== years[0]; });

    chartInstance = new window.Chart(chartCanvas, {
      type: 'line',
      data: {
        labels: series.map(function (p) { return formatDateShort(p.date, withYear); }),
        datasets: [{
          label: analytics.METRICS[metric].label,
          data: series.map(function (p) { return p.value; }),
          borderColor: '#111111',
          backgroundColor: '#111111',
          borderWidth: 3,
          pointRadius: 5,
          pointHoverRadius: 8,
          tension: 0
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false, // 高さは CSS の .chart-box に合わせる
        animation: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              title: function (items) { return formatDateJa(series[items[0].dataIndex].date); },
              label: function (item) { return formatMetricValue(series[item.dataIndex].value, metric); }
            }
          }
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: '#444444', font: { size: 12 } } },
          y: {
            // 回数・総負荷量は0から表示。重量は変化が見やすいよう0からにしない
            beginAtZero: metric !== 'maxWeight',
            grid: { color: '#e9e9e9' },
            ticks: { color: '#444444', font: { size: 12 }, precision: metric === 'maxReps' ? 0 : undefined }
          }
        }
      }
    });
    return true;
  }

  function handleMetricClick(event) {
    analysisState.metric = event.currentTarget.getAttribute('data-metric');
    renderAnalysis();
  }

  function handleAnalysisExerciseChange() {
    analysisState.exercise = analysisExerciseSelect.value;
    analysisState.weight = undefined; // 種目が変わったら重量は自動で選び直す
    renderAnalysis();
  }

  function handleAnalysisWeightChange() {
    var value = analysisWeightSelect.value;
    analysisState.weight = value === ALL_WEIGHTS_VALUE ? null : Number(value);
    renderAnalysis();
  }

  // =========================================================
  // 体重画面（体重の記録・一覧・編集・削除）
  // ---------------------------------------------------------
  // 体重は筋トレ記録とは別に保存される（storage.js の体重用の関数だけを使う）
  // =========================================================

  var bodyWeightDateInput = document.getElementById('weight-date-input');
  var bodyWeightInput = document.getElementById('weight-input');
  var bodyWeightExistingNote = document.getElementById('weight-existing-note');
  var bodyWeightSaveBtn = document.getElementById('weight-save-btn');
  var bodyWeightEditBanner = document.getElementById('weight-edit-banner');
  var bodyWeightEditBannerText = document.getElementById('weight-edit-banner-text');
  var bodyWeightCancelEditBtn = document.getElementById('weight-cancel-edit-btn');
  var bodyWeightBrokenNote = document.getElementById('weight-broken-note');
  var bodyWeightInvalidWarning = document.getElementById('weight-invalid-warning');
  var bodyWeightInvalidTitle = document.getElementById('weight-invalid-warning-title');
  var bodyWeightInvalidDownloadBtn = document.getElementById('weight-invalid-download-btn');
  var bodyWeightList = document.getElementById('weight-list');
  var emptyBodyWeightMessage = document.getElementById('empty-weight-message');
  // 体重グラフ
  var weightAnalytics = window.RepLogWeightAnalytics;
  var bodyWeightChartButtons = document.querySelectorAll('.segmented-btn[data-weight-chart]');
  var bodyWeightChartMessage = document.getElementById('weight-chart-message');
  var bodyWeightChartCard = document.getElementById('weight-chart-card');
  var bodyWeightChartTitle = document.getElementById('weight-chart-title');
  var bodyWeightChartCanvas = document.getElementById('weight-chart');
  var bodyWeightChartNote = document.getElementById('weight-chart-note');
  var bodyWeightChartMode = 'daily'; // 'daily'（日別）または 'weekly'（週平均）
  var bodyWeightChart = null;        // 今表示している Chart.js のグラフ

  // 一覧の体重を編集中なら、その記録のID。新しく記録しているときは null
  var editingBodyWeightId = null;
  // 体重の入力欄に、選んだ日の記録済みの値を自動で入れたかどうか
  // （自分で入力した値は、日付を変えても消さないようにするため）
  var bodyWeightPrefilled = false;
  // 日付を選ぶたびに増える番号。古い検索結果で表示を上書きしないために使う
  var bodyWeightRequestId = 0;

  // 65.4 → "65.4kg"、66 → "66.0kg"
  function formatKg(weight) {
    return weight.toFixed(1) + 'kg';
  }

  // 入力欄の文字を体重の数値にする。正しくなければエラー
  // ・全角数字や「，」「．」も受け付ける（日本語キーボード対策）
  // ・小数第2位以上は勝手に丸めずエラーにする
  // ・範囲（20.0〜300.0kg）のチェックは storage.js が行う
  function parseBodyWeightInput(text) {
    var s = String(text).trim()
      .replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); })
      .replace(/[．，,]/g, '.');
    if (!s) throw new Error('体重を入力してください');
    if (/^\d+\.\d{2,}$/.test(s)) throw new Error('体重は小数第1位まで入力してください（例：65.4）');
    if (!/^\d+(\.\d)?$/.test(s)) throw new Error('体重を数字で入力してください（例：65.4）');
    return Number(s);
  }

  // 選んだ日付にすでに記録があるか調べて、お知らせとボタンの文字を切り替える
  async function updateBodyWeightExistingNote() {
    var requestId = ++bodyWeightRequestId;
    var date = bodyWeightDateInput.value;
    var existing = null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      try {
        existing = await storage.getBodyWeightByDate(date);
      } catch (error) {
        console.error(error);
      }
    }
    if (requestId !== bodyWeightRequestId) return; // もっと新しい日付で調べ直している

    if (editingBodyWeightId) {
      // 編集中：別の記録がある日付を選んだときだけ知らせる（1日1件のため保存できない）
      var conflict = existing && existing.id !== editingBodyWeightId;
      bodyWeightExistingNote.hidden = !conflict;
      bodyWeightExistingNote.textContent = conflict
        ? 'この日はすでに ' + formatKg(existing.weight) + ' で記録されています。別の日付を選んでください'
        : '';
      bodyWeightSaveBtn.textContent = '変更を保存';
      return;
    }

    // 自動で入れた値は、日付を変えたら入れ直す（自分で入力した値はそのまま）
    if (bodyWeightPrefilled || !bodyWeightInput.value.trim()) {
      bodyWeightInput.value = existing ? existing.weight.toFixed(1) : '';
      bodyWeightPrefilled = !!existing;
    }
    bodyWeightExistingNote.hidden = !existing;
    bodyWeightExistingNote.textContent = existing
      ? 'この日は ' + formatKg(existing.weight) + ' で記録済みです。保存すると更新されます'
      : '';
    bodyWeightSaveBtn.textContent = existing ? '体重を更新' : '体重を保存';
  }

  // 体重画面全体を表示し直す
  async function renderBodyWeightView() {
    var entries = [];
    var loadFailed = false;
    try {
      entries = await storage.getBodyWeights(); // 壊れたデータがあれば、ここで退避される
    } catch (error) {
      console.error(error);
      loadFailed = true;
      showToast('体重の読み込みに失敗しました：' + error.message, true);
    }

    var backups = [];
    var invalid = [];
    try {
      backups = await storage.getBrokenBackups();
      invalid = await storage.getInvalidBodyWeights();
    } catch (error) {
      console.error(error);
    }
    bodyWeightBrokenNote.hidden = !backups.some(function (b) { return b.kind === 'bodyWeights'; });
    bodyWeightInvalidWarning.hidden = invalid.length === 0;
    bodyWeightInvalidTitle.textContent = '注意：表示できない体重記録が' + invalid.length + '件あります';

    bodyWeightList.innerHTML = '';
    bodyWeightList.hidden = entries.length === 0;
    emptyBodyWeightMessage.hidden = entries.length > 0 || loadFailed;
    entries.forEach(function (entry) {
      bodyWeightList.appendChild(
        el('div', { className: 'weight-item' + (entry.id === editingBodyWeightId ? ' is-editing' : '') }, [
          el('div', {}, [
            el('p', { className: 'weight-item-date', text: formatDateJa(entry.date) }),
            el('p', { className: 'weight-item-value', text: formatKg(entry.weight) })
          ]),
          el('div', { className: 'card-actions' }, [
            el('button', {
              className: 'btn btn-small',
              text: '編集',
              attrs: { type: 'button', 'data-action': 'edit-weight', 'data-id': entry.id }
            }),
            el('button', {
              className: 'btn btn-small',
              text: '削除',
              attrs: { type: 'button', 'data-action': 'delete-weight', 'data-id': entry.id }
            })
          ])
        ])
      );
    });

    renderBodyWeightChart(entries);
    await updateBodyWeightExistingNote();
  }

  // ---------- 体重の推移グラフ ----------

  // グラフ用の点を作る（計算は weight-analytics.js が担当）
  // @returns [{ label: 横軸の文字, title: 詳細表示の見出し, value: 体重, detail: 詳細表示の値 }]
  function buildBodyWeightPoints(entries, mode) {
    if (mode === 'weekly') {
      var weeks = weightAnalytics.buildWeeklyAverages(entries);
      var weekYears = weeks.map(function (w) { return w.weekStart.slice(0, 4); });
      var weekWithYear = weekYears.some(function (y) { return y !== weekYears[0]; });
      return weeks.map(function (w) {
        return {
          label: formatDateShort(w.weekStart, weekWithYear) + '〜',
          title: formatDateJa(w.weekStart) + '〜' + formatDateJa(w.weekEnd),
          value: w.value,
          detail: '平均 ' + formatKg(w.value) + '（' + w.days + '日分）'
        };
      });
    }
    var days = weightAnalytics.buildDailySeries(entries);
    var years = days.map(function (p) { return p.date.slice(0, 4); });
    var withYear = years.some(function (y) { return y !== years[0]; });
    return days.map(function (p) {
      return {
        label: formatDateShort(p.date, withYear),
        title: formatDateJa(p.date),
        value: p.value,
        detail: formatKg(p.value)
      };
    });
  }

  function renderBodyWeightChart(entries) {
    bodyWeightChartButtons.forEach(function (btn) {
      var active = btn.getAttribute('data-weight-chart') === bodyWeightChartMode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    if (bodyWeightChart) {
      bodyWeightChart.destroy(); // 前のグラフを消してから描き直す
      bodyWeightChart = null;
    }

    var points = buildBodyWeightPoints(entries, bodyWeightChartMode);
    if (points.length === 0) {
      bodyWeightChartCard.hidden = true;
      bodyWeightChartMessage.textContent = '体重を記録するとグラフが表示されます';
      bodyWeightChartMessage.hidden = false;
      return;
    }
    if (typeof window.Chart === 'undefined') {
      // Chart.js を読み込めなかった（インターネットにつながっていない など）
      bodyWeightChartCard.hidden = true;
      bodyWeightChartMessage.textContent = 'グラフを表示できませんでした（インターネットに接続すると表示されます）。体重の記録は下の一覧で確認できます。';
      bodyWeightChartMessage.hidden = false;
      return;
    }

    bodyWeightChartMessage.hidden = true;
    bodyWeightChartCard.hidden = false;
    var weekly = bodyWeightChartMode === 'weekly';
    bodyWeightChartTitle.textContent = weekly ? '週平均の体重（kg）' : '日別の体重（kg）';
    bodyWeightChartNote.textContent = weekly
      ? '月曜〜日曜を1週間とし、記録した日だけで平均しています（記録のない日は0kgとして数えません）。\n記録が1日もない週は表示しません。'
      : '記録した日だけを、古い順に並べています（記録のない日は0kgにせず、飛ばしています）。';

    bodyWeightChart = new window.Chart(bodyWeightChartCanvas, {
      type: 'line',
      data: {
        labels: points.map(function (p) { return p.label; }),
        datasets: [{
          label: weekly ? '週平均' : '体重',
          data: points.map(function (p) { return p.value; }),
          borderColor: '#111111',
          backgroundColor: '#111111',
          borderWidth: 3,
          // 点が多いときは小さくして線を見やすくする
          pointRadius: points.length > 60 ? 2 : 5,
          pointHoverRadius: 8,
          tension: 0
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false, // 高さは CSS の .chart-box に合わせる
        animation: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              title: function (items) { return points[items[0].dataIndex].title; },
              label: function (item) { return points[item.dataIndex].detail; }
            }
          }
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: '#444444', font: { size: 12 } } },
          // 体重は変化が見やすいよう、0からにしない。目盛りは小数第1位までにそろえる
          y: {
            beginAtZero: false,
            grid: { color: '#e9e9e9' },
            ticks: {
              color: '#444444',
              font: { size: 12 },
              precision: 1,
              callback: function (value) { return Number(value).toFixed(1); }
            }
          }
        }
      }
    });
  }

  async function handleBodyWeightChartModeClick(event) {
    bodyWeightChartMode = event.currentTarget.getAttribute('data-weight-chart');
    var entries = [];
    try {
      entries = await storage.getBodyWeights();
    } catch (error) {
      console.error(error);
    }
    renderBodyWeightChart(entries);
  }

  // 「体重を保存」「体重を更新」「変更を保存」ボタン
  async function handleBodyWeightSave() {
    if (bodyWeightSaveBtn.disabled) return; // 保存中（Enterキーの連打なども含めて二重に保存しない）
    var date = bodyWeightDateInput.value;
    var weight;
    try {
      weight = parseBodyWeightInput(bodyWeightInput.value);
    } catch (error) {
      showToast(error.message, true);
      return;
    }

    bodyWeightSaveBtn.disabled = true; // 二度押しで2回保存されないように
    try {
      if (editingBodyWeightId) {
        await storage.updateBodyWeight(editingBodyWeightId, { date: date, weight: weight });
        exitBodyWeightEdit();
        showToast('体重の変更を保存しました');
      } else {
        // すでに違う値が記録されている日なら、上書きしてよいか確認する
        var existing = await storage.getBodyWeightByDate(date);
        if (existing && existing.weight !== weight &&
            !confirm(formatDateJa(date) + 'の体重を\n' + formatKg(existing.weight) + ' → ' + formatKg(weight) + '\nに更新しますか？')) {
          return;
        }
        var result = await storage.saveBodyWeight({ date: date, weight: weight });
        showToast(result.created ? formatKg(weight) + 'を保存しました' : '体重を' + formatKg(weight) + 'に更新しました');
        bodyWeightInput.value = '';
        bodyWeightPrefilled = false;
      }
      await renderBodyWeightView();
    } catch (error) {
      console.error(error);
      showToast('保存できませんでした：' + error.message, true);
    } finally {
      bodyWeightSaveBtn.disabled = false;
    }
  }

  // 一覧の「編集」：入力欄に読み込んで編集を始める
  async function startBodyWeightEdit(id) {
    var entry = null;
    try {
      entry = (await storage.getBodyWeights()).filter(function (e) { return e.id === id; })[0] || null;
    } catch (error) {
      console.error(error);
    }
    if (!entry) {
      showToast('この体重記録が見つかりません（削除された可能性があります）', true);
      await renderBodyWeightView();
      return;
    }
    editingBodyWeightId = id;
    bodyWeightDateInput.value = entry.date;
    bodyWeightInput.value = entry.weight.toFixed(1);
    bodyWeightPrefilled = false;
    bodyWeightEditBannerText.textContent = formatDateJa(entry.date) + 'の体重を編集中';
    bodyWeightEditBanner.hidden = false;
    await renderBodyWeightView();
    window.scrollTo(0, 0); // 入力欄が見える位置へ
  }

  // 編集をやめて、新しく記録する状態に戻す（保存データには触らない）
  function exitBodyWeightEdit() {
    editingBodyWeightId = null;
    bodyWeightEditBanner.hidden = true;
    bodyWeightDateInput.value = todayString();
    bodyWeightInput.value = '';
    bodyWeightPrefilled = false;
  }

  async function handleBodyWeightCancelEdit() {
    exitBodyWeightEdit();
    await renderBodyWeightView();
  }

  // 一覧のボタン（編集・削除）をまとめて処理
  async function handleBodyWeightListClick(event) {
    var button = event.target.closest('button[data-action]');
    if (!button) return;
    var id = button.getAttribute('data-id');
    var action = button.getAttribute('data-action');

    if (action === 'edit-weight') {
      await startBodyWeightEdit(id);
      return;
    }
    if (action !== 'delete-weight') return;

    try {
      var entry = (await storage.getBodyWeights()).filter(function (e) { return e.id === id; })[0];
      if (!entry) {
        showToast('この体重記録が見つかりません（削除された可能性があります）', true);
        await renderBodyWeightView();
        return;
      }
      if (!confirm(formatDateJa(entry.date) + 'の体重（' + formatKg(entry.weight) + '）を削除しますか？\n（元に戻せません）')) return;
      await storage.deleteBodyWeight(id);
      if (id === editingBodyWeightId) exitBodyWeightEdit(); // 編集中の記録を削除したら編集も終了
      showToast('削除しました');
      await renderBodyWeightView();
    } catch (error) {
      console.error(error);
      showToast('削除に失敗しました', true);
    }
  }

  // 表示できない体重記録を、保存されている形のままJSONファイルとしてダウンロードする
  async function handleBodyWeightInvalidDownload() {
    try {
      var invalid = await storage.getInvalidBodyWeights();
      if (invalid.length === 0) {
        showToast('表示できない体重記録はありません', true);
        return;
      }
      var now = new Date().toISOString();
      var file = {
        app: 'RepLog',
        type: 'invalid-body-weights',
        note: '形式が正しくないため、アプリで表示できなかった体重記録です（保存されていた形のまま）',
        savedAt: now,
        invalidBodyWeights: invalid
      };
      downloadFile('replog-invalid-weights-' + formatDateTimeForFile(now) + '.json', JSON.stringify(file, null, 2), 'application/json');
      showToast('表示できない体重記録' + invalid.length + '件をファイルに保存しました');
    } catch (error) {
      console.error(error);
      showToast('ファイルに保存できませんでした', true);
    }
  }

  // =========================================================
  // 画面切り替え
  // =========================================================

  async function showView(viewName) {
    document.getElementById('view-record').hidden = viewName !== 'record';
    document.getElementById('view-history').hidden = viewName !== 'history';
    document.getElementById('view-analysis').hidden = viewName !== 'analysis';
    document.getElementById('view-weight').hidden = viewName !== 'weight';
    navButtons.forEach(function (btn) {
      btn.classList.toggle('is-active', btn.getAttribute('data-view') === viewName);
    });
    window.scrollTo(0, 0);
    if (viewName === 'history') {
      await renderHistory();
    } else if (viewName === 'record') {
      // 保存・削除・読み込みで記録が変わっているかもしれないので、
      // 種目の選択肢と前回記録を作り直す
      await refreshExerciseOptions();
      await updatePreviousRecord();
    } else if (viewName === 'analysis') {
      // 開くたびに最新の記録で集計し直す
      await renderAnalysis();
    } else if (viewName === 'weight') {
      // 読み込み（インポート）で体重が増えているかもしれないので作り直す
      await renderBodyWeightView();
    }
  }

  // =========================================================
  // 起動時の処理
  // =========================================================

  function init() {
    dateInput.value = todayString();
    renderExerciseOptions(); // まず定番の種目だけで表示
    renderDraft();
    // 記録から種目を集めて選択肢に追加してから、前回記録を探す
    refreshExerciseOptions().then(updatePreviousRecord);

    exerciseSelect.addEventListener('change', handleExerciseSelectChange);
    exerciseSelect.addEventListener('change', updatePreviousRecord);
    customExerciseInput.addEventListener('input', updatePreviousRecord);
    dateInput.addEventListener('change', updatePreviousRecord);
    copyPreviousBtn.addEventListener('click', handleCopyPrevious);
    addExerciseBtn.addEventListener('click', handleAddExercise);
    exerciseList.addEventListener('click', handleExerciseListClick);
    exerciseList.addEventListener('input', handleExerciseListInput);
    saveBtn.addEventListener('click', handleSave);
    cancelEditBtn.addEventListener('click', handleCancelEdit);
    historyList.addEventListener('click', handleHistoryClick);
    exportBtn.addEventListener('click', handleExport);
    brokenBackupList.addEventListener('click', handleBrokenBackupClick);
    invalidDownloadBtn.addEventListener('click', handleInvalidDownload);
    importBtn.addEventListener('click', function () {
      importFileInput.click(); // 見えないファイル選択欄を開く
    });
    importFileInput.addEventListener('change', handleImportFile);
    analysisExerciseSelect.addEventListener('change', handleAnalysisExerciseChange);
    analysisWeightSelect.addEventListener('change', handleAnalysisWeightChange);
    metricButtons.forEach(function (btn) {
      btn.addEventListener('click', handleMetricClick);
    });
    navButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        showView(btn.getAttribute('data-view'));
      });
    });

    // トレーニングカレンダー（履歴画面）
    calendarGrid.addEventListener('click', handleCalendarDayClick);
    calendarPrevBtn.addEventListener('click', function () { handleCalendarMonthChange(-1); });
    calendarNextBtn.addEventListener('click', function () { handleCalendarMonthChange(1); });
    weeklyGoalMinusBtn.addEventListener('click', function () { handleWeeklyGoalChange(-1); });
    weeklyGoalPlusBtn.addEventListener('click', function () { handleWeeklyGoalChange(1); });

    // 体重画面
    bodyWeightDateInput.value = todayString();
    bodyWeightDateInput.addEventListener('change', updateBodyWeightExistingNote);
    bodyWeightInput.addEventListener('input', function () {
      bodyWeightPrefilled = false; // 自分で入力した値は、日付を変えても消さない
    });
    bodyWeightInput.addEventListener('keydown', function (event) {
      // キーボードの「改行」「確定」で保存できるようにする（日本語入力の変換確定中は除く）
      if (event.key === 'Enter' && !event.isComposing) {
        event.preventDefault();
        handleBodyWeightSave();
      }
    });
    bodyWeightSaveBtn.addEventListener('click', handleBodyWeightSave);
    bodyWeightCancelEditBtn.addEventListener('click', handleBodyWeightCancelEdit);
    bodyWeightList.addEventListener('click', handleBodyWeightListClick);
    bodyWeightInvalidDownloadBtn.addEventListener('click', handleBodyWeightInvalidDownload);
    bodyWeightChartButtons.forEach(function (btn) {
      btn.addEventListener('click', handleBodyWeightChartModeClick);
    });

    // 保存前の入力があるままページを閉じようとしたら確認する
    window.addEventListener('beforeunload', function (event) {
      var unsavedBodyWeight = bodyWeightInput.value.trim() !== '' && !bodyWeightPrefilled && !editingBodyWeightId;
      if (draft.exercises.length > 0 || unsavedBodyWeight) {
        event.preventDefault();
        event.returnValue = '';
      }
    });
  }

  init();
})();
