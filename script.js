// Машыгуулардын тизмеси
const exercisePool = [
    "25 жолу Маэ Укэми (Алдыга кулап түшүү камсыздоосу)",
    "25 жолу Усиро Укэми (Аркага кулап түшүү камсыздоосу)",
    "1 мүнөт 'Креветка' көнүгүүсү (Эби)",
    "20 жолу балбандар көпүрөсү (Борцовский мост)",
    "30 секунд планка + 10 жолу отжимание",
    "30 жолу О-Сото-Гари ыкмасын курулай кайталоо (Имитация)",
    "30 жолу Иппон Сеой-Нагэ ыкмасына кирүүнү кайталоо"
];

// Комбинация генераторунун базасы
const attackOpeners = ["Алдоочу О-Сото-Гари чабуулу", "Иппон Сеой-Нагэ ыкмасына кирүү", "Жеңди төмөн катуу тартып тең салмактан чыгаруу", "О-Госи бел ыкмасына аракет кылуу"];
const counters = ["каршылаш бели менен блоктоп калды", "атаандаш салмагын согончогуна таштады", "атаандаш аркага кадам таштап качып кетти"];
const finishers = ["ошол замат ички жагынан Ко-Усиро-Гари илип тартуусуна өт!", "кубаттуу Хараи-Госи менен шыпырып ыргыт!", "жерде Хон-Кэса-Гатмэ ыкмасы менен бекем басып кал!"];

// Сакталган маалыматтар
let totalWorkouts = parseInt(localStorage.getItem('shadow_dojo_streak')) || 0;
let errorJournal = JSON.parse(localStorage.getItem('shadow_dojo_errors')) || [];

document.addEventListener('DOMContentLoaded', () => {
    updateUI();
    renderErrors();
});

// Барактарды алмаштыруу
function switchTab(tabName) {
    document.querySelectorAll('.tab-content').forEach(sect => sect.classList.remove('active'));
    document.querySelectorAll('.nav-link').forEach(link => link.classList.remove('active'));

    document.getElementById(`sect-${tabName}`).classList.add('active');
    document.getElementById(`tab-${tabName}`).classList.add('active');
}

// Күндүн тапшырмасын түзүү
function generateDailyWorkout() {
    const shuffled = [...exercisePool].sort(() => 0.5 - Math.random());
    const list = document.getElementById('workout-list');
    list.innerHTML = '';
    shuffled.slice(0, 3).forEach(ex => {
        const li = document.createElement('li');
        li.textContent = ex;
        list.appendChild(li);
    });
    document.getElementById('workout-box').classList.remove('hidden');
}

function completeDailyWorkout() {
    totalWorkouts++;
    localStorage.setItem('shadow_dojo_streak', totalWorkouts);
    updateUI();
    document.getElementById('workout-box').classList.add('hidden');
    alert("Ийгилик Китепке жазылды! Тажрыйба упайы кошулду.");
}

// Комбинация түзүү (Рэндзоку-Вадза)
function generateCombination() {
    const o = attackOpeners[Math.floor(Math.random() * attackOpeners.length)];
    const c = counters[Math.floor(Math.random() * counters.length)];
    const f = finishers[Math.floor(Math.random() * finishers.length)];

    document.getElementById('combo-text').innerHTML = `«${o} ➔ <em>${c}</em> ➔ ${f}»`;
    document.getElementById('combo-box').classList.remove('hidden');
}

// Каталар күндөлүгү
function addErrorRecord() {
    const tech = document.getElementById('error-technique').value.trim();
    const desc = document.getElementById('error-desc').value.trim();

    if(!tech || !desc) return alert("Эки талааны тең толтуруңуз, жазуу бош калбашы керек.");

    errorJournal.push({ tech, desc });
    localStorage.setItem('shadow_dojo_errors', JSON.stringify(errorJournal));
    
    document.getElementById('error-technique').value = '';
    document.getElementById('error-desc').value = '';
    
    renderErrors();
}

function renderErrors() {
    const list = document.getElementById('journal-list');
    list.innerHTML = '';
    errorJournal.forEach(item => {
        const li = document.createElement('li');
        li.className = 'journal-item';
        li.innerHTML = `<strong>${item.tech}:</strong> ${item.desc}`;
        list.appendChild(li);
    });
}

// Даражаларды жана интерфейсти жаңылоо
function updateUI() {
    document.getElementById('stat-streak').textContent = totalWorkouts;

    let rank = "Ак кур";
    let progress = 0;

    if (totalWorkouts < 5) {
        rank = "Ак кур";
        progress = (totalWorkouts / 5) * 100;
    } else if (totalWorkouts < 12) {
        rank = "Сары кур";
        progress = ((totalWorkouts - 5) / 7) * 100;
    } else if (totalWorkouts < 25) {
        rank = "Жашыл кур";
        progress = ((totalWorkouts - 12) / 13) * 100;
    } else {
        rank = "Кара кур";
        progress = 100;
    }

    document.getElementById('stat-rank').textContent = rank;
    document.getElementById('progress-fill').style.width = `${progress}%`;

    // Медалдарды текшерүү
    if (totalWorkouts >= 1) document.getElementById('ach-1').classList.add('unlocked');
    if (totalWorkouts >= 7) document.getElementById('ach-2').classList.add('unlocked');
    if (totalWorkouts >= 12) document.getElementById('ach-3').classList.add('unlocked');
}

function resetProgress() {
    if (confirm("Бардык жазууларды өчүрүп, китепти отко өрттөгүңүз келеби?")) {
        totalWorkouts = 0;
        errorJournal = [];
        localStorage.clear();
        updateUI();
        renderErrors();
    }
}