<script setup lang="ts">
import { computed, onMounted, ref, watch, nextTick } from "vue";
import {
  actions,
  bits,
  cars,
  defaults,
  paints,
  parts,
  choices,
  builds,
  order,
  setup,
  spec,
  type Act,
} from "../../packages/game-data";
import { places, dist } from "../../packages/map-data";
import { body, speed } from "../../packages/physics";
import { type State, type Actor } from "../../packages/protocol";
import { Scene } from "./scene";
import { City } from "./network";
import { preload, sprite } from "./art/stack";
import { map } from "./maps";
import Hud from "./Hud.vue";
const city = new City(),
  { user, state: s, connected, note, error, board } = city;
const cityEl = ref<HTMLCanvasElement>(),
  preview = ref<HTMLCanvasElement>(),
  big = ref<HTMLCanvasElement>();
const ready = ref(false),
  name = ref(""),
  starter = ref(2),
  panel = ref(""),
  rebind = ref<Act>(),
  model = ref(0),
  paint = ref(0),
  part = ref(0),
  kit = ref(-1),
  choice = ref(0),
  waypoint = ref(-1),
  chat = ref(""),
  fps = ref(0),
  visiblePlayers = ref(0),
  info = ref(false);
const starters = [0, 2, 5],
  menu = ["车手手册", "游戏设置", "按键设置", "音频设置", "我的纪录"],
  services = ["我的车库", "星港车行", "东岸改装厂"];
const prefs = computed(() => user.value?.settings || defaults());
const goal = computed(() => s.value?.race?.end ?? waypoint.value);
const km = ref(0),
  gear = ref("N"),
  rev = ref(0.05),
  angle = ref(0);
const near = computed(() => {
  if (!s.value) return -1;
  const p = s.value.me;
  return places.findIndex(
    (o, i) => dist(o, p) < (i < 3 ? 10 : 11) && (i < 3 || o.kind === "start"),
  );
});
const key = (k: Act) =>
  prefs.value.keys[k].replace(/^Key/, "").replace("ShiftLeft", "Shift");
const hint = computed(() => {
  if (!s.value || panel.value) return "";
  const st = s.value,
    i = near.value;
  if (st.invite)
    return (
      st.invite +
      " 发来双闪约战   [ " +
      key("interact") +
      " ] 接受   [ " +
      key("no") +
      " ] 拒绝"
    );
  if (st.heat) return km.value < 5 ? "按住 " + key("give") + " 两秒认罚" : "";
  if (st.race || st.law) return "";
  if (i >= 0 && i < 3 && km.value < 7)
    return (
      "[ " +
      key("interact") +
      " ]  " +
      services[i] +
      "     [ " +
      key("map") +
      " ]  城市地图"
    );
  if (st.feature && st.feature.start === i)
    return (
      "[ " +
      key("interact") +
      " ]  电台赛 · " +
      places[st.feature.end].name +
      "   加奖 " +
      st.feature.bonus +
      " CR"
    );
  if (i >= 3)
    return "[ " + key("interact") + " ]  " + places[i].name + " · 集合发车";
  return "";
});
const keys = new Set<string>(),
  mask = () =>
    panel.value
      ? 0
      : bits.reduce(
          (n, k, i) => (keys.has(prefs.value.keys[k]) ? n | (1 << i) : n),
          0,
        );
function stop() {
  keys.clear();
  city.input(0, true);
}
function open(title = "") {
  city.sound.cue("tap");
  stop();
  panel.value = title;
  rebind.value = undefined;
  if (!user.value) return;
  if (title === "附近车手") city.send("board");
  if (services.includes(title)) {
    model.value = user.value.car;
    paint.value = s.value!.me.m[0];
    selectPart(0);
  }
  if (title === "附近消息")
    nextTick(() => document.querySelector<HTMLInputElement>("#chat")?.focus());
}
function save() {
  city.send("settings", { value: prefs.value });
}
function interact() {
  if (!s.value || panel.value) return;
  if (s.value.invite) {
    city.send("accept");
    return;
  }
  const i = near.value;
  if (i < 0) return city.show("靠近店铺或公共发车线使用");
  if (i >= 3) city.send("join");
  else if (km.value < 7 && !s.value.law && !s.value.race) open(services[i]);
  else city.show("请在自由驾驶时靠边停车");
}
function enter() {
  if (!name.value.trim()) return;
  city.sound.start();
  city.send("enter", {
    token: "",
    name: name.value.trim(),
    car: starter.value,
  });
}
function down(e: KeyboardEvent) {
  if (!user.value || !s.value) return;
  city.sound.start();
  if (rebind.value) {
    e.preventDefault();
    let a = rebind.value,
      old = prefs.value.keys[a];
    const other = Object.keys(actions).find(
      (k) => prefs.value.keys[k as Act] === e.code,
    ) as Act;
    if (other) prefs.value.keys[other] = old;
    prefs.value.keys[a] = e.code;
    rebind.value = undefined;
    save();
    return;
  }
  const action = (Object.keys(actions) as Act[]).find(
    (k) => prefs.value.keys[k] === e.code,
  );
  if (panel.value === "附近消息" && e.code !== "Escape") return;
  if (!action && e.code !== "Escape" && e.code !== "F3") return;
  e.preventDefault();
  if (e.repeat) return;
  if (e.code === "F3") {
    info.value = !info.value;
    return;
  }
  if (action === "menu" || e.code === "Escape")
    return open(panel.value ? "" : "车手手册");
  if (panel.value) {
    if (
      (action === "players" && panel.value === "附近车手") ||
      (action === "map" && panel.value === "城市地图")
    )
      open();
    return;
  }
  if (action === "interact") return interact();
  if (action === "map") return open("城市地图");
  if (action === "players") return open("附近车手");
  if (action === "chat") return open("附近消息");
  if (action === "reset" || action === "duel" || action === "no")
    city.send(action);
  keys.add(e.code);
  city.input(mask(), true);
}
function selectPart(i: number) {
  kit.value = -1;
  part.value = i;
  choice.value = s.value?.me.m[i] ?? 0;
}
const quote = computed(() => {
  const u = user.value;
  if (!u || panel.value !== services[2]) return;
  return order(
    u.garage[u.car],
    u.inventory?.[u.car],
    kit.value < 0 ? part.value : kit.value,
    choice.value,
    kit.value >= 0,
  );
});
const adjustments = computed(() => {
  const u = user.value,
    q = quote.value;
  if (!u || !q) return "";
  return q.next
    .map((v, i) => (u.garage[u.car][i] === v ? "" : choices[i][v]))
    .filter(Boolean)
    .join(" / ");
});
const mods = computed(() => {
  const m = (user.value?.garage[model.value] || setup()).slice();
  if (quote.value) return quote.value.next;
  if (panel.value === services[1] && !user.value?.garage[model.value])
    m[0] = paint.value;
  return m;
});
const stats = computed(() => {
  if (!s.value) return [];
  const a = spec(model.value, mods.value),
    b = spec(s.value.me.car, s.value.me.m);
  return (
    ["top", "acc", "turn", "grip", "brake", "kg", "slide", "wetGrip"] as const
  ).map((k, i) => ({
    name: [
      "极速 KM/H",
      "加速",
      "转向",
      "抓地",
      "制动",
      "重量 KG",
      "甩尾",
      "湿地系数",
    ][i],
    num: +a[k].toFixed(2),
    other: +b[k].toFixed(2),
    gain: (a[k] - b[k]) * (k === "kg" ? -1 : 1),
    pct: Math.min(100, (a[k] * 100) / [310, 15, 3, 13, 19, 1850, 2.2, 1][i]),
  }));
});
const owned = computed(() => !!user.value?.garage[model.value]);
const pay = computed(() =>
  panel.value === services[2]
    ? (quote.value?.cost ?? 0)
    : owned.value
      ? 0
      : cars[model.value].price,
);
function trade() {
  const tune = panel.value === services[2];
  if (tune && kit.value >= 0)
    return city.send("kit", { id: kit.value, value: model.value });
  city.send(tune ? "tune" : owned.value ? "equip" : "buy", {
    id: tune ? part.value : model.value,
    value: tune ? choice.value : paint.value,
  });
}
function navigate(i: number) {
  waypoint.value = i;
  open();
  city.show(i < 0 ? "已清除导航" : "前往 " + places[i].name);
}
function say() {
  city.send("say", { value: chat.value });
  chat.value = "";
  open();
}
const soundItems = ["music", "effects", "ambient"] as const;
const switches = ["follow", "nav", "boost", "low", "ghost"] as const;
function mapClick(e: MouseEvent) {
  const rect = big.value!.getBoundingClientRect(),
    x = (((e.clientX - rect.left) * 736) / rect.width - 368) / 0.382 + 95,
    y = (((e.clientY - rect.top) * 456) / rect.height - 228) / 0.382 - 505;
  let i = places
    .map((o, i) => ({ d: dist(o, { x, y }), i }))
    .sort((a, b) => a.d - b.d)[0];
  if (i.d < 60) navigate(i.i);
}
let last = 0,
  acc = 0,
  stamp = 0,
  frames = 0;
onMounted(async () => {
  try {
    await Promise.all([preload(), document.fonts.load("12px fusion")]);
  } catch {
    error.value = "资源加载失败，请检查连接并刷新";
    return;
  }
  city.connect();
  const scene = new Scene(cityEl.value!);
  window.addEventListener("keydown", down);
  window.addEventListener("keyup", (e) => {
    keys.delete(e.code);
    city.input(mask(), true);
  });
  window.addEventListener("blur", stop);
  window.addEventListener("pointerdown", () => city.sound.start());
  const demo: Actor = {
    ...body(),
    name: "",
    id: "intro",
    keys: 0,
    m: setup(),
    car: 2,
  };
  const intro = {
    tick: 0,
    me: demo,
    rain: true,
    hour: 22,
    others: [],
  } as unknown as State;
  const taxi = { ...demo, id: "cab", car: 6, y: 14, x: 0, a: 0 };
  function loop(t: number) {
    let elapsed = Math.min(t - last, 100);
    last = t;
    frames++;
    if (t - stamp > 1000) {
      fps.value = Math.round((frames * 1000) / (t - stamp));
      stamp = t;
      frames = 0;
    }
    if (!city.me || !s.value || !user.value) {
      demo.car = starter.value;
      demo.m[0] = starter.value === 0 ? 2 : starter.value === 5 ? 3 : 0;
      intro.tick = Math.floor(t * 0.06);
      taxi.x = ((t * 0.009) % 104) - 42;
      intro.others = [taxi];
      scene.draw(intro, demo, defaults(), true);
    } else {
      acc += elapsed * 0.06;
      const steps = Math.floor(acc);
      acc -= steps;
      city.predict(mask(), steps);
      const p = city.me,
        others = [...city.others.values()],
        state = s.value;
      const k = Math.round(speed(p) * 3.6),
        g = Math.min(6, 1 + Math.floor(k / 42));
      km.value = k;
      gear.value =
        k < 1
          ? "N"
          : Math.cos(p.a) * p.vx + Math.sin(p.a) * p.vy < 0
            ? "R"
            : String(g);
      rev.value = Math.min(
        1,
        0.1 + (k - (g - 1) * 42) / 53 + (g > 1 ? 0.16 : 0),
      );
      const ghost = city.replay();
      scene.draw(
        { ...state, others: ghost ? [ghost, ...others] : others },
        p,
        prefs.value,
      );
      angle.value = scene.a;
      if (info.value) visiblePlayers.value = scene.visiblePlayers;
      if (waypoint.value >= 0 && dist(p, places[waypoint.value]) < 8)
        waypoint.value = -1;
      if (frames % 3 === 0) {
        const mini = document.querySelector<HTMLCanvasElement>("#mini");
        if (mini)
          map(
            mini,
            p,
            others,
            goal.value,
            false,
            scene.a,
            state.feature?.start,
          );
        if (big.value)
          map(big.value, p, others, goal.value, true, 0, state.feature?.start);
        city.sound.update(state, prefs.value, rev.value, gear.value);
      }
    }
    if (preview.value) {
      let g = preview.value.getContext("2d")!,
        i = panel.value ? model.value : starter.value;
      g.imageSmoothingEnabled = false;
      g.clearRect(0, 0, 210, 108);
      g.fillStyle = "#070d20";
      g.beginPath();
      g.ellipse(105, 68, 63, 22, 0, 0, Math.PI * 2);
      g.fill();
      g.drawImage(
        sprite(i, panel.value ? mods.value : demo.m, t * 0.00065 + 0.4),
        12,
        -42,
        186,
        186,
      );
    }
    requestAnimationFrame(loop);
  }
  loop(performance.now());
  ready.value = true;
});
</script>
<template>
  <canvas id="city" ref="cityEl"></canvas>
  <div v-if="!ready" class="veil">
    {{ error || "OVERDRIVE　/　正在装载星港市" }}
  </div>
  <div v-else-if="!user || !s" class="intro">
    <section class="welcome">
      <h4><i class="checks"></i>　STARPORT CITY　 /　 星港市</h4>
      <div class="logo">
        <div>街区狂飙</div>
        OVER<span>DRIVE</span>
      </div>
      <form @submit.prevent="enter">
        <div class="row split">
          <span>车手登记</span><small>01　/　选择初始车辆</small>
        </div>
        <input
          maxlength="10"
          v-model="name"
          placeholder="输入车手昵称"
          autocomplete="off"
          aria-label="车手昵称"
        />
        <div class="row choose">
          <button
            type="button"
            v-for="i in starters"
            :key="i"
            :class="{ active: i === starter }"
            @click="starter = i"
          >
            {{ cars[i].name.split(" ")[0] }}
          </button>
        </div>
        <div class="preview">
          <canvas ref="preview" width="210" height="108"></canvas
          ><span>{{ cars[starter].name }}</span
          ><small>{{ cars[starter].top }} KM/H</small>
        </div>
        <button class="primary" :disabled="!connected || !name.trim()">
          驶入星港市 <span>ENTER　>></span>
        </button>
        <p class="bad" v-if="error">{{ error }}</p>
        <p v-else>
          <small>{{
            connected ? "本机自动保存游客通行证" : "正在连接城市…"
          }}</small>
        </p>
      </form>
    </section>
  </div>
  <template v-if="user && s">
    <Hud
      :s="s"
      :user="user"
      :goal="goal"
      :speed="km"
      :gear="gear"
      :rev="rev"
      :hint="hint"
      :notice="panel ? '' : note"
      :angle="angle"
    />
    <div class="veil" v-if="panel" @mousedown.self="open()">
      <section class="panel" :class="{ wide: panel === '城市地图' }">
        <header>
          <div>
            <small>OVERDRIVE　 /　 STARPORT</small>
            <h2>{{ panel }}</h2>
          </div>
          <button @click="open()">返回　ESC</button>
        </header>
        <button
          class="live-race"
          v-if="s.feature && (panel === '城市地图' || panel === '附近车手')"
          @click="navigate(s.feature.start)"
        >
          <span
            >FM 98.6　{{ places[s.feature.start].name }} >
            {{ places[s.feature.end].name }}</span
          >
          <span
            >+{{ s.feature.bonus }} CR　{{ s.feature.count }}/8　{{
              Math.ceil((s.feature.closes - s.tick) / 60)
            }}
            s　导航</span
          >
        </button>
        <template v-if="panel === '城市地图'">
          <canvas
            class="big"
            ref="big"
            width="736"
            height="456"
            @click="mapClick"
          ></canvas>
          <div class="row wrap">
            <button
              v-for="(o, i) in places"
              :key="i"
              @click="navigate(i)"
              :class="{ active: goal === i }"
            >
              {{ o.name }}</button><button @click="navigate(-1)">清除</button>
          </div>
        </template>
        <template v-else-if="services.includes(panel)">
          <div class="shop">
            <div>
              <div class="preview">
                <canvas ref="preview" width="210" height="108"></canvas
                ><span>{{ cars[model].name }}</span
                ><small>{{ cars[model].cls }} 级</small>
              </div>
              <h4>性能　<small>当前 / 预览</small></h4>
              <div v-for="row in stats" class="stat">
                <span>{{ row.name }}</span>
                <div class="meter">
                  <div :style="{ width: row.pct + '%' }"></div>
                </div>
                <small>{{ row.other }}</small><b
                  :class="{ gain: row.gain > 0, loss: row.gain < 0 }"
                  >{{ row.num }}</b
                >
              </div>
            </div>
            <div>
              <template v-if="panel === services[2]">
                <div class="kitbar">
                  <button
                    v-for="(pack, i) in builds"
                    :class="{ active: kit === i }"
                    @click="kit = i"
                  >
                    {{ pack.name }}
                  </button>
                </div>
                <div class="parts">
                  <button
                    v-for="([label], i) in parts"
                    :class="{ active: kit < 0 && part === i }"
                    @click="selectPart(i)"
                  >
                    {{ label }}
                  </button>
                </div>
                <section v-if="kit >= 0" class="recipe">
                  <h4>{{ builds[kit].name }}　<small>整套预览</small></h4>
                  {{ builds[kit].desc }}
                  <p>{{ adjustments || "当前车辆已装配" }}</p>
                </section>
                <template v-else>
                  <h4>
                    {{ parts[part][0] }}　<small
                      >已装
                      {{ choices[part][user.garage[user.car][part]] }}</small
                    >
                  </h4>
                  <div v-if="part" class="kitbar options">
                    <button
                      v-for="(label, v) in choices[part]"
                      :class="{ active: choice === v }"
                      @click="choice = v"
                    >
                      {{ label }}
                    </button>
                  </div>
                </template>
              </template>
              <template v-else>
                <button
                  class="list"
                  v-for="i in cars
                    .map((_, i) => i)
                    .filter((i) => panel === services[1] || user!.garage[i])"
                  :key="i"
                  @click="model = i"
                  :class="{ active: model === i }"
                >
                  {{ cars[i].name }}
                  <span>{{
                    user.garage[i] ? "已拥有" : cars[i].price + " CR"
                  }}</span>
                </button>
              </template>
              <div
                class="row wrap palette"
                v-if="panel === services[2] ? kit < 0 && part === 0 : !owned"
              >
                <button
                  v-for="(c, i) in paints"
                  :style="{ background: c }"
                  :class="{ selected: mods[0] === i }"
                  @click="panel === services[2] ? (choice = i) : (paint = i)"
                  :aria-label="'车漆' + i"
                ></button>
              </div>
            </div>
          </div>
          <div v-if="quote" class="ownership">
            配件随车保存　·　已购配件可免费换装
            <b>{{
              quote.changed
                ? pay
                  ? "仅收取新增配件费用"
                  : "免费装配"
                : "当前配置"
            }}</b>
          </div>
          <div class="price">
            <b>{{ user.cash }} CR</b
            ><button
              class="primary"
              :disabled="
                user.cash < pay ||
                (panel === services[2] ? !quote?.changed : model === user.car)
              "
              @click="trade"
            >
              {{
                panel === services[2]
                  ? "确认改装"
                  : owned
                    ? "切换车辆"
                    : "确认购买"
              }}　{{ pay ? pay + " CR" : "" }}
            </button>
          </div>
        </template>
        <template v-else-if="panel === '附近车手'">
          <h4>附近车手　/　全城 {{ s.online }} 人在线</h4>
          <p v-for="o in s.others.filter((o) => o.name)" :key="o.id">
            {{ o.name }}　{{ cars[o.car].name }}　{{
              Math.round(dist(s.me, o))
            }}
            m
          </p>
          <p v-if="!s.others.some((o) => o.name)" class="muted">
            附近暂无其他车手
          </p>
          <p>
            集合中　{{
              s.events.map((i) => places[i].name).join("　") || "暂无"
            }}
          </p>
          <h4>全城声望榜</h4>
          <div v-for="(row, i) in board" class="row split">
            <b>{{ i + 1 }}　{{ row.name }}</b
            ><span>{{ row.rep }} REP　{{ row.wins }} 胜</span>
          </div>
        </template>
        <form v-else-if="panel === '附近消息'" @submit.prevent="say">
          <input
            id="chat"
            v-model="chat"
            maxlength="48"
            placeholder="按 Enter 发送给附近车手"
          />
        </form>
        <template v-else>
          <div class="tabs wrap">
            <button
              v-for="tab in menu"
              @click="open(tab)"
              :class="{ active: panel === tab }"
            >
              {{ tab }}
            </button>
          </div>
          <template v-if="panel === menu[0]">
            <h4>滨海大道　/　自由驾驶</h4>
            <p>
              {{ key("gas") }} 加速　{{ key("stop") }} 刹车或倒车　{{
                key("left")
              }}
              / {{ key("right") }} 转向　{{ key("slide") }} 漂移　{{
                key("boost")
              }}
              增压
            </p>
            <p>
              {{ key("map") }} 地图选地标　{{
                key("interact")
              }}
              停车进店或报名　{{ key("players") }} 附近与榜单　{{ key("chat") }}
              消息
            </p>
            <p>
              沿海向东开到南堤出发线，按
              {{ key("interact") }}
              集合。独自报名可计时。只看终点，自选路线。靠近车手按
              {{ key("duel") }} 双闪约战。
            </p>
            <p>
              持续危险驾驶会引来巡警。停车长按 {{ key("give") }} 两秒可认罚。
            </p>
            <button
              v-if="s.race"
              @click="
                city.send('leave');
                open();
              "
            >
              退出本场赛事
            </button>
          </template>
          <template v-if="panel === menu[1]">
            <label
              >镜头缩放 {{ prefs.zoom.toFixed(2) }}
              <input
                type="range"
                v-model.number="prefs.zoom"
                min=".7"
                max="1.45"
                step=".05"
                @change="save"
            /></label>
            <label v-for="(k, i) in switches"
              >{{
                [
                  "跟随车头旋转",
                  "终点方向提示",
                  "允许使用增压",
                  "低画质",
                  "个人计时最佳幽灵车",
                ][i]
              }}<button
                @click="
                  prefs[k] = !prefs[k];
                  save();
                "
              >
                {{ prefs[k] ? "开启" : "关闭" }}
              </button></label
            >
            <label
              >双闪约战<button
                @click="
                  prefs.invite = !prefs.invite;
                  save();
                "
              >
                {{ prefs.invite ? "接受所有人" : "完全关闭" }}
              </button></label
            >
          </template>
          <div class="bind" v-if="panel === menu[2]">
            <label v-for="(v, k) in actions"
              >{{ v
              }}<button @click="rebind = k">
                {{ rebind === k ? "按下新键" : key(k) }}
              </button></label
            >
          </div>
          <template v-if="panel === menu[3]"
            ><label v-for="(k, i) in soundItems"
              >{{ ["电台音乐", "车辆与音效", "城市环境"][i] }}　{{
                Math.round(prefs[k] * 100)
              }}%<input
                type="range"
                min="0"
                max="1"
                step=".01"
                v-model.number="prefs[k]"
                @change="save" /></label
          ></template>
          <template v-if="panel === menu[4]"
            ><p>
              完赛 {{ user.stats.races }}　获胜 {{ user.stats.wins }}　逃脱
              {{ user.stats.escaped }}　被捕 {{ user.stats.busted }}
            </p>
            <div v-for="(time, k) in user.best" class="row split">
              <span
                >{{ places[+k.split("-")[0]].name }} >
                {{ places[+k.split("-")[1]].name }}</span
              ><b>{{ (time / 60).toFixed(2) }} s</b>
            </div></template
          >
        </template>
        <div
          class="msg"
          v-if="note && panel !== '城市地图' && panel !== '附近车手'"
        >
          {{ note }}
        </div>
      </section>
    </div>
    <div v-if="!connected" class="veil">
      {{ error || "连接中断，正在重连星港市…" }}
    </div>
    <div
      class="diag"
      v-if="info"
      :data-visible="visiblePlayers"
      :data-tick="s.tick"
      :data-rain="s.rain"
    >
      {{ fps }} FPS　X {{ s.me.x.toFixed(1) }} Y {{ s.me.y.toFixed(1) }}　{{
        s.tick
      }}　AOI {{ s.others.length }}　VIEW {{ visiblePlayers }}　ACK
      {{ city.ackMs.value }} ms　BUF
      {{ Math.round((city.timeline.delay * 1000) / 60) }} ms
    </div>
  </template>
</template>
