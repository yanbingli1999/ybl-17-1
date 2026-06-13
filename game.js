const SAMPLE_VALUES = {
    mineral: { name: '海底矿石', value: 50, rarity: 0.35, weight: 1 },
    fossil: { name: '远古化石', value: 120, rarity: 0.18, weight: 2 },
    creature: { name: '深海生物', value: 180, rarity: 0.15, weight: 2 },
    thermal: { name: '热液样本', value: 250, rarity: 0.10, weight: 3 },
    artifact: { name: '神秘遗物', value: 500, rarity: 0.05, weight: 1 },
    plant: { name: '深海植物', value: 80, rarity: 0.25, weight: 1 },
    toxic: { name: '毒素样本', value: 150, rarity: 0.12, weight: 1 }
};

const EQUIPMENT_DEFS = {
    engine: { name: '推进引擎', maxHp: 100, effect: '动力与航行效率' },
    sonar: { name: '声呐系统', maxHp: 100, effect: '扫描范围与精度' },
    oxygen: { name: '氧气循环', maxHp: 100, effect: '氧气消耗速率' },
    hull: { name: '耐压船体', maxHp: 100, effect: '抗压力与抗损伤' },
    sampler: { name: '采集装置', maxHp: 100, effect: '采样效率与成功率' },
    shield: { name: '防护护盾', maxHp: 100, effect: '生物攻击减伤' }
};

const ACCIDENT_TABLE = [
    { id: 'pressure_leak', name: '压力泄漏', minDepth: 500, chance: 0.08, damage: { hull: 15 }, msg: '警告：船体出现微小裂缝，压力泄漏！' },
    { id: 'power_surge', name: '电力过载', minDepth: 200, chance: 0.06, damage: { engine: 10, sonar: 5 }, msg: '警报：电力系统过载，设备受损！' },
    { id: 'oxygen_fail', name: '氧气故障', minDepth: 300, chance: 0.05, damage: { oxygen: 20 }, msg: '警告：氧气循环系统故障！' },
    { id: 'creature_attack', name: '生物袭击', minDepth: 100, chance: 0.04, damage: { hull: 25, shield: 30 }, msg: '危险：深海生物发起攻击！' },
    { id: 'sampler_jam', name: '采样器卡壳', minDepth: 0, chance: 0.03, damage: { sampler: 25 }, msg: '提示：采样装置机械故障！' },
    { id: 'collision', name: '海底碰撞', minDepth: 0, chance: 0.05, damage: { hull: 20, engine: 10 }, msg: '警告：潜艇撞击海底障碍物！' }
];

const CREATURE_TYPES = [
    { name: '深海巨鱿', damage: 20, speed: 1, noiseThreshold: 60 },
    { name: '深渊鲨群', damage: 15, speed: 2, noiseThreshold: 50 },
    { name: '发光水母群', damage: 8, speed: 1, noiseThreshold: 40 },
    { name: '未知巨型生物', damage: 40, speed: 1, noiseThreshold: 80 }
];

const MAP_SIZE = 30;
const SONAR_RADIUS = 4;
const MAX_SAMPLES = 10;
const BASE_POS = { x: 15, y: 15 };

class AbyssGame {
    constructor() {
        this.state = null;
        this.canvas = null;
        this.ctx = null;
        this.animationId = null;
        this.scanPulse = 0;
        this.bindKeyboard();
        this.checkSaveExists();
    }

    checkSaveExists() {
        const save = localStorage.getItem('abyss_save');
        const loadBtn = document.getElementById('load-btn');
        if (loadBtn) {
            loadBtn.disabled = !save;
        }
    }

    bindKeyboard() {
        document.addEventListener('keydown', (e) => {
            if (!this.state || this.state.gameOver) return;
            const key = e.key.toLowerCase();
            if (key === 'w' || key === 'arrowup') { this.move(0, -1); e.preventDefault(); }
            else if (key === 's' || key === 'arrowdown') { this.move(0, 1); e.preventDefault(); }
            else if (key === 'a' || key === 'arrowleft') { this.move(-1, 0); e.preventDefault(); }
            else if (key === 'd' || key === 'arrowright') { this.move(1, 0); e.preventDefault(); }
            else if (key === ' ') { this.scan(); e.preventDefault(); }
            else if (key === 'e') { this.sample(); }
            else if (key === 'r') { this.repair(); }
            else if (key === 'h') { this.confirmReturn(); }
        });
    }

    newExpedition() {
        this.state = {
            oxygen: 100,
            power: 100,
            noise: 0,
            pressure: 0,
            hull: 100,
            pos: { x: BASE_POS.x, y: BASE_POS.y },
            depth: 0,
            turn: 0,
            samples: [],
            equipment: {},
            map: [],
            revealed: [],
            logs: [],
            crew: { morale: 100, fatigue: 0, injuries: 0 },
            creatures: [],
            currents: [],
            returning: false,
            gameOver: false,
            totalResearch: 0
        };

        for (const key in EQUIPMENT_DEFS) {
            this.state.equipment[key] = { hp: EQUIPMENT_DEFS[key].maxHp };
        }

        this.generateMap();
        this.spawnCurrents();
        this.spawnCreatures();
        this.initRevealed();

        this.showScreen('game-screen');
        this.initCanvas();
        this.addLog('info', '探险开始：潜艇已从基地出发，下潜至目标海域。');
        this.addLog('info', `当前深度 ${this.state.depth}m，所有系统正常。`);
        this.updateUI();
        this.startAnimation();
    }

    generateMap() {
        this.state.map = [];
        for (let y = 0; y < MAP_SIZE; y++) {
            const row = [];
            for (let x = 0; x < MAP_SIZE; x++) {
                const tile = { x, y, type: 'water', sample: null, depth: this.calculateDepth(x, y) };
                if (!(x === BASE_POS.x && y === BASE_POS.y)) {
                    const rand = Math.random();
                    let cumulative = 0;
                    for (const [key, val] of Object.entries(SAMPLE_VALUES)) {
                        cumulative += val.rarity;
                        if (rand < cumulative) {
                            tile.sample = key;
                            break;
                        }
                    }
                }
                row.push(tile);
            }
            this.state.map.push(row);
        }
        this.state.map[BASE_POS.y][BASE_POS.x].type = 'base';
        this.state.map[BASE_POS.y][BASE_POS.x].sample = null;
    }

    calculateDepth(x, y) {
        const dx = x - BASE_POS.x;
        const dy = y - BASE_POS.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        return Math.floor(dist * 80 + Math.random() * 50);
    }

    spawnCurrents() {
        this.state.currents = [];
        const currentCount = 12;
        const directions = [{dx:1,dy:0},{dx:-1,dy:0},{dx:0,dy:1},{dx:0,dy:-1},{dx:1,dy:1},{dx:-1,dy:-1}];
        for (let i = 0; i < currentCount; i++) {
            const x = Math.floor(Math.random() * MAP_SIZE);
            const y = Math.floor(Math.random() * MAP_SIZE);
            if (Math.abs(x - BASE_POS.x) < 3 && Math.abs(y - BASE_POS.y) < 3) continue;
            const dir = directions[Math.floor(Math.random() * directions.length)];
            const strength = 1 + Math.floor(Math.random() * 3);
            this.state.currents.push({ x, y, dx: dir.dx, dy: dir.dy, strength });
        }
    }

    spawnCreatures() {
        this.state.creatures = [];
        const creatureCount = 6;
        for (let i = 0; i < creatureCount; i++) {
            let x, y;
            do {
                x = Math.floor(Math.random() * MAP_SIZE);
                y = Math.floor(Math.random() * MAP_SIZE);
            } while (Math.abs(x - BASE_POS.x) < 4 && Math.abs(y - BASE_POS.y) < 4);
            const type = CREATURE_TYPES[Math.floor(Math.random() * CREATURE_TYPES.length)];
            this.state.creatures.push({ x, y, type, hp: 100, active: false });
        }
    }

    initRevealed() {
        this.state.revealed = [];
        for (let y = 0; y < MAP_SIZE; y++) {
            const row = [];
            for (let x = 0; x < MAP_SIZE; x++) {
                row.push(false);
            }
            this.state.revealed.push(row);
        }
        this.revealArea(BASE_POS.x, BASE_POS.y, 2);
    }

    revealArea(cx, cy, radius) {
        for (let dy = -radius; dy <= radius; dy++) {
            for (let dx = -radius; dx <= radius; dx++) {
                const x = cx + dx;
                const y = cy + dy;
                if (x >= 0 && x < MAP_SIZE && y >= 0 && y < MAP_SIZE) {
                    if (dx * dx + dy * dy <= radius * radius) {
                        this.state.revealed[y][x] = true;
                    }
                }
            }
        }
    }

    initCanvas() {
        this.canvas = document.getElementById('sonar-canvas');
        this.ctx = this.canvas.getContext('2d');
    }

    startAnimation() {
        if (this.animationId) cancelAnimationFrame(this.animationId);
        const animate = () => {
            this.scanPulse = (this.scanPulse + 0.02) % 1;
            this.renderSonar();
            this.animationId = requestAnimationFrame(animate);
        };
        animate();
    }

    stopAnimation() {
        if (this.animationId) {
            cancelAnimationFrame(this.animationId);
            this.animationId = null;
        }
    }

    renderSonar() {
        if (!this.ctx || !this.state) return;
        const ctx = this.ctx;
        const w = this.canvas.width;
        const h = this.canvas.height;
        const cx = w / 2;
        const cy = h / 2;
        const cellSize = Math.min(w, h) / (SONAR_RADIUS * 2 + 2);

        ctx.fillStyle = '#000814';
        ctx.fillRect(0, 0, w, h);

        ctx.strokeStyle = 'rgba(0, 100, 150, 0.3)';
        ctx.lineWidth = 1;
        for (let r = 1; r <= 4; r++) {
            ctx.beginPath();
            ctx.arc(cx, cy, r * cellSize, 0, Math.PI * 2);
            ctx.stroke();
        }
        ctx.beginPath();
        ctx.moveTo(cx - 4 * cellSize, cy);
        ctx.lineTo(cx + 4 * cellSize, cy);
        ctx.moveTo(cx, cy - 4 * cellSize);
        ctx.lineTo(cx, cy + 4 * cellSize);
        ctx.stroke();

        const pulseAngle = this.scanPulse * Math.PI * 2;
        const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, 4 * cellSize);
        gradient.addColorStop(0, 'rgba(0, 255, 204, 0)');
        gradient.addColorStop(0.7, 'rgba(0, 255, 204, 0.05)');
        gradient.addColorStop(1, 'rgba(0, 255, 204, 0)');
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(pulseAngle);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, 4 * cellSize, -0.3, 0.3);
        ctx.closePath();
        ctx.fillStyle = 'rgba(0, 255, 204, 0.15)';
        ctx.fill();
        ctx.restore();

        const subX = this.state.pos.x;
        const subY = this.state.pos.y;

        for (let dy = -SONAR_RADIUS; dy <= SONAR_RADIUS; dy++) {
            for (let dx = -SONAR_RADIUS; dx <= SONAR_RADIUS; dx++) {
                const mx = subX + dx;
                const my = subY + dy;
                if (mx < 0 || mx >= MAP_SIZE || my < 0 || my >= MAP_SIZE) continue;
                if (dx * dx + dy * dy > SONAR_RADIUS * SONAR_RADIUS) continue;
                if (!this.state.revealed[my][mx]) continue;

                const drawX = cx + dx * cellSize;
                const drawY = cy + dy * cellSize;
                const tile = this.state.map[my][mx];

                if (tile.type === 'base') {
                    this.drawDot(drawX, drawY, '#44ff88', 8);
                }
                if (tile.sample) {
                    this.drawDot(drawX, drawY, '#ffdd44', 5);
                }
            }
        }

        for (const cur of this.state.currents) {
            const dx = cur.x - subX;
            const dy = cur.y - subY;
            if (dx * dx + dy * dy <= SONAR_RADIUS * SONAR_RADIUS) {
                const drawX = cx + dx * cellSize;
                const drawY = cy + dy * cellSize;
                if (this.state.revealed[cur.y][cur.x]) {
                    this.drawArrow(drawX, drawY, cur.dx, cur.dy, '#aa44ff', cellSize);
                }
            }
        }

        for (const cr of this.state.creatures) {
            if (!cr.active) continue;
            const dx = cr.x - subX;
            const dy = cr.y - subY;
            if (dx * dx + dy * dy <= SONAR_RADIUS * SONAR_RADIUS) {
                const drawX = cx + dx * cellSize;
                const drawY = cy + dy * cellSize;
                this.drawDot(drawX, drawY, '#ff4466', 6);
            }
        }

        this.drawSub(cx, cy, cellSize);
    }

    drawDot(x, y, color, size) {
        const ctx = this.ctx;
        ctx.beginPath();
        ctx.arc(x, y, size, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.shadowColor = color;
        ctx.shadowBlur = 10;
        ctx.fill();
        ctx.shadowBlur = 0;
    }

    drawArrow(x, y, dx, dy, color, size) {
        const ctx = this.ctx;
        const len = size * 0.7;
        const angle = Math.atan2(dy, dx);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(angle);
        ctx.strokeStyle = color;
        ctx.shadowColor = color;
        ctx.shadowBlur = 8;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-len / 2, 0);
        ctx.lineTo(len / 2, 0);
        ctx.lineTo(len / 2 - 5, -4);
        ctx.moveTo(len / 2, 0);
        ctx.lineTo(len / 2 - 5, 4);
        ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.restore();
    }

    drawSub(x, y, size) {
        const ctx = this.ctx;
        const s = size * 0.8;
        ctx.save();
        ctx.translate(x, y);
        ctx.fillStyle = '#00ffcc';
        ctx.shadowColor = '#00ffcc';
        ctx.shadowBlur = 15;
        ctx.beginPath();
        ctx.ellipse(0, 0, s * 0.7, s * 0.35, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(s * 0.1, -s * 0.2, s * 0.18, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.restore();
    }

    move(dx, dy) {
        if (!this.state || this.state.gameOver) return;
        if (this.state.power < 2 || this.state.oxygen < 3) {
            this.addLog('danger', '资源不足，无法航行！');
            return;
        }

        let nx = this.state.pos.x + dx;
        let ny = this.state.pos.y + dy;

        const currentPush = this.getCurrentAt(this.state.pos.x, this.state.pos.y);
        if (currentPush) {
            const pushX = currentPush.dx * currentPush.strength;
            const pushY = currentPush.dy * currentPush.strength;
            if (Math.random() < 0.4 * currentPush.strength) {
                nx += currentPush.dx;
                ny += currentPush.dy;
                this.addLog('event', `暗流推动潜艇偏离航线！方向(${currentPush.dx>0?'东':currentPush.dx<0?'西':''}${currentPush.dy>0?'南':currentPush.dy<0?'北':''})`);
            }
        }

        nx = Math.max(0, Math.min(MAP_SIZE - 1, nx));
        ny = Math.max(0, Math.min(MAP_SIZE - 1, ny));

        if (nx === this.state.pos.x && ny === this.state.pos.y) {
            this.addLog('warning', '无法前进，已到达海域边界。');
            return;
        }

        this.state.pos.x = nx;
        this.state.pos.y = ny;
        this.state.turn++;

        const engineEff = this.getEquipmentEfficiency('engine');
        const oxygenEff = this.getEquipmentEfficiency('oxygen');

        this.state.oxygen = Math.max(0, this.state.oxygen - Math.ceil(3 / oxygenEff));
        this.state.power = Math.max(0, this.state.power - Math.ceil(2 / engineEff));
        this.state.noise = Math.min(100, this.state.noise + Math.ceil(5 * engineEff));

        const tile = this.state.map[ny][nx];
        this.state.depth = tile.depth;
        this.state.pressure = Math.min(100, Math.floor(tile.depth / 15));

        this.revealArea(nx, ny, 1);

        this.addLog('info', `航行至坐标(${nx},${ny})，深度${tile.depth}m。`);

        if (tile.type === 'base') {
            this.addLog('success', '潜艇已返回基地！');
            if (this.state.returning) {
                this.endExpedition(true);
                return;
            }
        }

        this.checkPressureDamage();
        this.checkCreatureAggro();
        this.moveCreatures();
        this.checkAccidents();
        this.passiveNoiseDecay();
        this.checkDeath();
        this.updateUI();
    }

    getCurrentAt(x, y) {
        return this.state.currents.find(c => c.x === x && c.y === y);
    }

    getEquipmentEfficiency(key) {
        const eq = this.state.equipment[key];
        if (!eq) return 1;
        const hp = eq.hp;
        if (hp <= 0) return 0.3;
        if (hp < 30) return 0.6;
        if (hp < 60) return 0.8;
        return 1;
    }

    scan() {
        if (!this.state || this.state.gameOver) return;
        if (this.state.power < 10) {
            this.addLog('danger', '电量不足，无法启动声呐！');
            return;
        }
        if (this.state.equipment.sonar.hp <= 0) {
            this.addLog('danger', '声呐系统已损坏，无法扫描！');
            return;
        }

        const sonarEff = this.getEquipmentEfficiency('sonar');
        const radius = Math.max(2, Math.floor(SONAR_RADIUS * sonarEff));

        this.state.power -= 10;
        this.state.noise = Math.min(100, this.state.noise + 15);
        this.state.turn++;

        this.revealArea(this.state.pos.x, this.state.pos.y, radius);

        let found = [];
        for (let dy = -radius; dy <= radius; dy++) {
            for (let dx = -radius; dx <= radius; dx++) {
                const mx = this.state.pos.x + dx;
                const my = this.state.pos.y + dy;
                if (mx < 0 || mx >= MAP_SIZE || my < 0 || my >= MAP_SIZE) continue;
                if (dx * dx + dy * dy > radius * radius) continue;
                const tile = this.state.map[my][mx];
                if (tile.sample) {
                    const sv = SAMPLE_VALUES[tile.sample];
                    if (!found.includes(sv.name)) found.push(sv.name);
                }
            }
        }

        this.addLog('info', `声呐扫描完成，范围${radius}格。`);
        if (found.length > 0) {
            this.addLog('success', `探测到样本信号：${found.join('、')}`);
        }

        this.checkCreatureAggro();
        this.checkDeath();
        this.updateUI();
    }

    sample() {
        if (!this.state || this.state.gameOver) return;
        const tile = this.state.map[this.state.pos.y][this.state.pos.x];

        if (!tile.sample) {
            this.addLog('warning', '当前位置没有可采集的样本。');
            return;
        }
        if (this.state.samples.length >= MAX_SAMPLES) {
            this.addLog('warning', '样本舱已满，无法采集更多样本！');
            return;
        }
        if (this.state.oxygen < 5 || this.state.power < 5) {
            this.addLog('danger', '资源不足，无法进行采样！');
            return;
        }
        if (this.state.equipment.sampler.hp <= 0) {
            this.addLog('danger', '采样装置已损坏，无法采样！');
            return;
        }

        const samplerEff = this.getEquipmentEfficiency('sampler');
        const success = Math.random() < (0.7 + 0.3 * samplerEff);

        this.state.oxygen -= 5;
        this.state.power -= 5;
        this.state.turn++;

        if (success) {
            const sampleKey = tile.sample;
            const sv = SAMPLE_VALUES[sampleKey];
            let totalWeight = this.state.samples.reduce((s, k) => s + SAMPLE_VALUES[k].weight, 0);
            if (totalWeight + sv.weight > MAX_SAMPLES) {
                this.addLog('warning', `样本舱容量不足！${sv.name}重量${sv.weight}，超出负载。`);
            } else {
                this.state.samples.push(sampleKey);
                tile.sample = null;
                this.addLog('success', `成功采集${sv.name}！科研价值${sv.value}点。`);
            }
        } else {
            this.addLog('warning', '采样失败，样本在采集过程中散失。');
            if (Math.random() < 0.3) {
                this.state.equipment.sampler.hp = Math.max(0, this.state.equipment.sampler.hp - 5);
                this.addLog('danger', '采样装置因操作失误受损！');
            }
        }

        this.state.noise = Math.min(100, this.state.noise + 3);
        this.checkCreatureAggro();
        this.checkAccidents();
        this.checkDeath();
        this.updateUI();
    }

    repair() {
        if (!this.state || this.state.gameOver) return;
        if (this.state.power < 15) {
            this.addLog('danger', '电量不足，无法进行维修！');
            return;
        }

        this.state.power -= 15;
        this.state.noise = Math.min(100, this.state.noise + 10);
        this.state.turn++;

        let repaired = [];
        for (const key in this.state.equipment) {
            const eq = this.state.equipment[key];
            const def = EQUIPMENT_DEFS[key];
            if (eq.hp < def.maxHp) {
                const heal = 15 + Math.floor(Math.random() * 10);
                eq.hp = Math.min(def.maxHp, eq.hp + heal);
                repaired.push(`${def.name}+${heal}`);
            }
        }

        const hullHeal = 10 + Math.floor(Math.random() * 10);
        this.state.hull = Math.min(100, this.state.hull + hullHeal);
        repaired.push(`船体+${hullHeal}`);

        this.addLog('success', `维修完成：${repaired.join('，')}`);

        this.checkCreatureAggro();
        this.checkDeath();
        this.updateUI();
    }

    confirmReturn() {
        if (!this.state || this.state.gameOver) return;

        const dx = BASE_POS.x - this.state.pos.x;
        const dy = BASE_POS.y - this.state.pos.y;
        const distance = Math.sqrt(dx * dx + dy * dy);
        const risk = this.calculateReturnRisk(distance);
        const estOxygen = Math.ceil(distance * 3 / this.getEquipmentEfficiency('oxygen'));
        const estPower = Math.ceil(distance * 2 / this.getEquipmentEfficiency('engine'));

        const content = `
            <p><strong>返航评估报告</strong></p>
            <p>距离基地：${distance.toFixed(1)} 格</p>
            <p>预计氧气消耗：${estOxygen}（当前：${this.state.oxygen}）</p>
            <p>预计电量消耗：${estPower}（当前：${this.state.power}）</p>
            <p>深度压力：${this.state.pressure}%</p>
            <p>当前噪声：${this.state.noise}%</p>
            <p>船体完整度：${this.state.hull}%</p>
            <hr style="border-color: #004466; margin: 10px 0;">
            <p><strong>返航风险等级：<span style="color:${risk.color}">${risk.level}</span></strong></p>
            <p>${risk.desc}</p>
            <p style="color:#ffaa00">已采集样本：${this.state.samples.length} 个</p>
        `;

        this.showModal('确认返航', content, [
            { text: '确认返航', action: () => this.doReturn(risk), primary: true },
            { text: '取消', action: () => this.hideModal() }
        ]);
    }

    calculateReturnRisk(distance) {
        let riskScore = 0;
        riskScore += distance * 3;
        riskScore += this.state.noise * 0.5;
        riskScore += (100 - this.state.hull) * 0.4;
        riskScore += this.state.pressure * 0.3;
        if (this.state.oxygen < distance * 3) riskScore += 50;
        if (this.state.power < distance * 2) riskScore += 40;
        for (const key in this.state.equipment) {
            if (this.state.equipment[key].hp < 30) riskScore += 10;
        }

        if (riskScore < 30) {
            return { level: '低风险', color: '#66ff99', score: riskScore, desc: '航线安全，预计可顺利返回基地。' };
        } else if (riskScore < 60) {
            return { level: '中风险', color: '#ffdd44', score: riskScore, desc: '存在一定风险，需谨慎操作。途中可能发生意外。' };
        } else if (riskScore < 90) {
            return { level: '高风险', color: '#ff8844', score: riskScore, desc: '危险！资源紧张或设备状态差，返航途中可能遭遇致命事故。' };
        } else {
            return { level: '极高风险', color: '#ff4444', score: riskScore, desc: '极度危险！不建议在此状态下返航，几乎必然出事。' };
        }
    }

    doReturn(risk) {
        this.hideModal();
        this.state.returning = true;
        this.addLog('event', `开始返航！风险等级：${risk.level}`);

        const roll = Math.random() * 100;
        if (roll < risk.score * 0.6) {
            const badEvents = Math.ceil(risk.score / 30);
            for (let i = 0; i < badEvents; i++) {
                this.simulateReturnAccident(risk);
                if (this.state.gameOver) return;
            }
        }

        if (this.state.hull <= 0 || this.state.oxygen <= 0) {
            this.endExpedition(false);
            return;
        }

        this.addLog('success', '历经艰险，潜艇成功返回基地！');
        this.state.pos.x = BASE_POS.x;
        this.state.pos.y = BASE_POS.y;
        this.updateUI();
        this.endExpedition(true);
    }

    simulateReturnAccident(risk) {
        const accidents = [
            () => {
                const dmg = 10 + Math.floor(Math.random() * 20);
                this.state.hull = Math.max(0, this.state.hull - dmg);
                this.addLog('danger', `返航途中遭遇暗流冲击！船体-${dmg}`);
            },
            () => {
                const oxy = 5 + Math.floor(Math.random() * 15);
                this.state.oxygen = Math.max(0, this.state.oxygen - oxy);
                this.addLog('danger', `氧气循环系统故障！氧气-${oxy}`);
            },
            () => {
                const pow = 5 + Math.floor(Math.random() * 15);
                this.state.power = Math.max(0, this.state.power - pow);
                this.addLog('danger', `推进引擎过载！电量-${pow}`);
            },
            () => {
                const dmg = 15 + Math.floor(Math.random() * 25);
                this.state.hull = Math.max(0, this.state.hull - dmg);
                this.addLog('danger', `深海生物追击！船体-${dmg}`);
            },
            () => {
                for (const key in this.state.equipment) {
                    this.state.equipment[key].hp = Math.max(0, this.state.equipment[key].hp - 8);
                }
                this.addLog('danger', `设备系统集体故障！`);
            }
        ];
        accidents[Math.floor(Math.random() * accidents.length)]();
    }

    checkPressureDamage() {
        const hullEff = this.getEquipmentEfficiency('hull');
        if (this.state.pressure > 50 / hullEff) {
            const dmgChance = (this.state.pressure - 50 / hullEff) / 100;
            if (Math.random() < dmgChance) {
                const dmg = 3 + Math.floor(Math.random() * 5);
                this.state.hull = Math.max(0, this.state.hull - dmg);
                this.state.equipment.hull.hp = Math.max(0, this.state.equipment.hull.hp - dmg);
                if (dmg >= 5) {
                    this.addLog('danger', `深度压力过大，船体受损！-${dmg}`);
                }
            }
        }
    }

    checkCreatureAggro() {
        for (const cr of this.state.creatures) {
            const dx = cr.x - this.state.pos.x;
            const dy = cr.y - this.state.pos.y;
            const dist = Math.sqrt(dx * dx + dy * dy);

            if (this.state.noise >= cr.type.noiseThreshold && dist < 10) {
                if (!cr.active) {
                    cr.active = true;
                    this.addLog('danger', `警告：${cr.type.name}被噪声吸引，正在接近！`);
                }
            }

            if (cr.active && dist < 1.5) {
                const shieldEff = this.getEquipmentEfficiency('shield');
                const actualDmg = Math.ceil(cr.type.damage * (1 - shieldEff * 0.5));
                this.state.hull = Math.max(0, this.state.hull - actualDmg);
                this.state.equipment.shield.hp = Math.max(0, this.state.equipment.shield.hp - Math.ceil(cr.type.damage * 0.5));
                this.addLog('danger', `${cr.type.name}发动攻击！船体-${actualDmg}`);

                if (this.state.noise > 30) {
                    this.state.noise = Math.max(0, this.state.noise - 20);
                }
                cr.active = false;
            }
        }
    }

    moveCreatures() {
        for (const cr of this.state.creatures) {
            if (!cr.active) continue;
            const dx = this.state.pos.x - cr.x;
            const dy = this.state.pos.y - cr.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            if (dist > 0.5) {
                const mvX = Math.sign(dx);
                const mvY = Math.sign(dy);
                if (Math.random() < cr.type.speed * 0.7) {
                    cr.x = Math.max(0, Math.min(MAP_SIZE - 1, cr.x + mvX));
                }
                if (Math.random() < cr.type.speed * 0.7) {
                    cr.y = Math.max(0, Math.min(MAP_SIZE - 1, cr.y + mvY));
                }
            }

            if (this.state.noise < cr.type.noiseThreshold * 0.6 && dist > 6) {
                cr.active = false;
                this.addLog('info', `${cr.type.name}失去兴趣，离开了。`);
            }
        }
    }

    checkAccidents() {
        const depth = this.state.depth;
        for (const acc of ACCIDENT_TABLE) {
            if (depth < acc.minDepth) continue;
            if (Math.random() < acc.chance) {
                this.addLog(acc.id.includes('creature') || acc.id.includes('collision') ? 'danger' : 'warning', acc.msg);
                for (const [key, dmg] of Object.entries(acc.damage)) {
                    if (key === 'hull') {
                        this.state.hull = Math.max(0, this.state.hull - dmg);
                    }
                    if (this.state.equipment[key]) {
                        this.state.equipment[key].hp = Math.max(0, this.state.equipment[key].hp - dmg);
                    }
                }
            }
        }
    }

    passiveNoiseDecay() {
        this.state.noise = Math.max(0, this.state.noise - 2);
    }

    checkDeath() {
        if (this.state.oxygen <= 0) {
            this.addLog('danger', '氧气耗尽！船员窒息...');
            this.endExpedition(false, 'oxygen');
        } else if (this.state.hull <= 0) {
            this.addLog('danger', '船体崩溃！深海压力涌入...');
            this.endExpedition(false, 'hull');
        } else if (this.state.power <= 0 && this.state.equipment.engine.hp <= 0) {
            this.addLog('danger', '动力全失，潜艇永远沉入深海...');
            this.endExpedition(false, 'power');
        }
    }

    endExpedition(success, deathCause = null) {
        this.state.gameOver = true;
        this.stopAnimation();

        const sampleValue = this.state.samples.reduce((s, k) => s + SAMPLE_VALUES[k].value, 0);
        const sampleCount = this.state.samples.length;
        const bonus = success ? 1 : 0;
        const depthBonus = success ? Math.floor(this.state.depth / 10) : 0;
        const total = sampleValue * bonus + depthBonus;

        this.state.totalResearch = total;

        if (localStorage.getItem('abyss_total_research')) {
            const prev = parseInt(localStorage.getItem('abyss_total_research'));
            localStorage.setItem('abyss_total_research', prev + total);
        } else {
            localStorage.setItem('abyss_total_research', total);
        }

        localStorage.removeItem('abyss_save');

        const titleEl = document.getElementById('result-title');
        const contentEl = document.getElementById('result-content');

        if (success) {
            titleEl.textContent = '探险成功';
            titleEl.className = 'success';
        } else {
            titleEl.textContent = '探险失败';
            titleEl.className = 'failure';
        }

        let deathText = '';
        if (deathCause === 'oxygen') deathText = '<div class="result-row"><span class="result-label">失事原因</span><span class="result-value danger">氧气耗尽</span></div>';
        else if (deathCause === 'hull') deathText = '<div class="result-row"><span class="result-label">失事原因</span><span class="result-value danger">船体破裂</span></div>';
        else if (deathCause === 'power') deathText = '<div class="result-row"><span class="result-label">失事原因</span><span class="result-value danger">动力全失</span></div>';

        let sampleDetails = '';
        const sampleCountMap = {};
        for (const k of this.state.samples) {
            sampleCountMap[k] = (sampleCountMap[k] || 0) + 1;
        }
        for (const [k, c] of Object.entries(sampleCountMap)) {
            const sv = SAMPLE_VALUES[k];
            sampleDetails += `<div class="result-row"><span class="result-label">${sv.name} ×${c}</span><span class="result-value">${sv.value * c} 点</span></div>`;
        }

        contentEl.innerHTML = `
            ${deathText}
            <div class="result-row"><span class="result-label">探险回合</span><span class="result-value">${this.state.turn}</span></div>
            <div class="result-row"><span class="result-label">最大深度</span><span class="result-value">${this.state.depth}m</span></div>
            <div class="result-row"><span class="result-label">采集样本</span><span class="result-value">${sampleCount} / ${MAX_SAMPLES}</span></div>
            ${sampleDetails}
            ${success ? `<div class="result-row"><span class="result-label">深度奖励</span><span class="result-value">${depthBonus} 点</span></div>` : ''}
            <div class="result-row result-total"><span class="result-label">总计科研收益</span><span class="result-value gold">${total} 点</span></div>
            <div class="result-row"><span class="result-label">累计科研点数</span><span class="result-value gold">${localStorage.getItem('abyss_total_research')} 点</span></div>
        `;

        this.showScreen('result-screen');
    }

    updateUI() {
        if (!this.state) return;

        document.getElementById('oxygen-bar').style.width = this.state.oxygen + '%';
        document.getElementById('power-bar').style.width = this.state.power + '%';
        document.getElementById('noise-bar').style.width = this.state.noise + '%';
        document.getElementById('pressure-bar').style.width = this.state.pressure + '%';

        document.getElementById('oxygen-val').textContent = this.state.oxygen;
        document.getElementById('power-val').textContent = this.state.power;
        document.getElementById('noise-val').textContent = this.state.noise;
        document.getElementById('pressure-val').textContent = this.state.pressure;

        document.getElementById('depth-val').textContent = this.state.depth + 'm';
        document.getElementById('pos-val').textContent = `(${this.state.pos.x},${this.state.pos.y})`;
        document.getElementById('hull-val').textContent = this.state.hull + '%';
        document.getElementById('sample-val').textContent = this.state.samples.length + '/' + MAX_SAMPLES;

        const eqHtml = [];
        for (const [key, val] of Object.entries(EQUIPMENT_DEFS)) {
            const hp = this.state.equipment[key].hp;
            const maxHp = val.maxHp;
            const percent = Math.floor(hp / maxHp * 100);
            let cls = '';
            let hpCls = '';
            if (hp <= 0) { cls = 'destroyed'; hpCls = 'critical'; }
            else if (hp < 30) { cls = 'damaged'; hpCls = 'critical'; }
            else if (hp < 60) { hpCls = 'low'; }
            eqHtml.push(`<div class="equip-item ${cls}"><span class="equip-name">${val.name}</span><span class="equip-hp ${hpCls}">${percent}%</span></div>`);
        }
        document.getElementById('equipment-status').innerHTML = eqHtml.join('');

        const scanBtn = document.getElementById('scan-btn');
        const sampleBtn = document.getElementById('sample-btn');
        const repairBtn = document.getElementById('repair-btn');
        if (scanBtn) scanBtn.disabled = this.state.power < 10 || this.state.equipment.sonar.hp <= 0;
        if (sampleBtn) {
            const tile = this.state.map[this.state.pos.y][this.state.pos.x];
            sampleBtn.disabled = !tile.sample || this.state.samples.length >= MAX_SAMPLES || this.state.oxygen < 5 || this.state.power < 5 || this.state.equipment.sampler.hp <= 0;
        }
        if (repairBtn) repairBtn.disabled = this.state.power < 15;
    }

    addLog(type, message) {
        const time = `[回合${this.state.turn}]`;
        this.state.logs.push({ type, message, time });
        const logEl = document.getElementById('log-content');
        if (logEl) {
            const div = document.createElement('div');
            div.className = `log-entry log-${type}`;
            div.textContent = `${time} ${message}`;
            logEl.appendChild(div);
            logEl.scrollTop = logEl.scrollHeight;

            while (logEl.children.length > 50) {
                logEl.removeChild(logEl.firstChild);
            }
        }
    }

    showScreen(id) {
        document.querySelectorAll('.screen').forEach(s => s.classList.add('hidden'));
        document.getElementById(id).classList.remove('hidden');
    }

    showModal(title, content, buttons) {
        document.getElementById('modal-title').textContent = title;
        document.getElementById('modal-content').innerHTML = content;
        const btnContainer = document.getElementById('modal-buttons');
        btnContainer.innerHTML = '';
        for (const btn of buttons) {
            const b = document.createElement('button');
            b.textContent = btn.text;
            b.className = btn.primary ? 'btn-primary' : 'btn-secondary';
            b.onclick = btn.action;
            btnContainer.appendChild(b);
        }
        document.getElementById('modal-overlay').classList.remove('hidden');
    }

    hideModal() {
        document.getElementById('modal-overlay').classList.add('hidden');
    }

    showHelp() {
        const panel = document.getElementById('help-panel');
        panel.classList.toggle('hidden');
    }

    saveGame() {
        if (!this.state || this.state.gameOver) return;
        localStorage.setItem('abyss_save', JSON.stringify(this.state));
        this.addLog('success', '游戏已保存。');
        this.showModal('保存成功', '<p>探险进度已保存至本地存储。</p><p>可从主菜单点击"继续存档"恢复游戏。</p>', [
            { text: '确定', action: () => this.hideModal(), primary: true }
        ]);
        this.checkSaveExists();
    }

    loadSave() {
        const save = localStorage.getItem('abyss_save');
        if (!save) {
            this.showModal('读取失败', '<p>没有找到存档文件。</p>', [
                { text: '确定', action: () => this.hideModal(), primary: true }
            ]);
            return;
        }
        try {
            this.state = JSON.parse(save);
            this.showScreen('game-screen');
            this.initCanvas();
            this.startAnimation();
            document.getElementById('log-content').innerHTML = '';
            for (const log of this.state.logs.slice(-50)) {
                const div = document.createElement('div');
                div.className = `log-entry log-${log.type}`;
                div.textContent = `${log.time} ${log.message}`;
                document.getElementById('log-content').appendChild(div);
            }
            document.getElementById('log-content').scrollTop = document.getElementById('log-content').scrollHeight;
            this.updateUI();
        } catch (e) {
            this.showModal('读取失败', '<p>存档文件已损坏。</p>', [
                { text: '确定', action: () => this.hideModal(), primary: true }
            ]);
        }
    }

    backToMenu() {
        this.stopAnimation();
        this.state = null;
        this.checkSaveExists();
        this.showScreen('main-menu');
    }
}

const game = new AbyssGame();
