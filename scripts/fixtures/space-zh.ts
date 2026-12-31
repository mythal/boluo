import type { SpaceFixture } from './types.ts';

export const SPACE_ZH: SpaceFixture = {
  key: 'baigexiang',
  name: '白鸽巷 1928',
  description:
    '1928 年秋，老城北白鸽巷的恒兴当铺深夜走水。火势扑灭后，残存的典当簿里夹出三张没有航期的船票，落款全都指向十年前停运的旧渡口。四位原本只在茶馆照面的熟人，先后收到了同一封字迹潦草的便签。\n\nCoC 7e 调查向文字团，节奏偏慢，欢迎围观。',
  ownerKey: 'yuzhou',
  language: 'zh-CN',
  defaultDiceType: 'd100',
  isPublic: true,
  explorable: true,
  allowSpectator: true,
  createdDaysAgo: 45,
  members: [
    { userKey: 'yuzhou', isAdmin: true, isGameMaster: true, joinedDaysAgo: 45 },
    { userKey: 'qiao', isAdmin: true, isGameMaster: false, joinedDaysAgo: 44 },
    { userKey: 'xunian', joinedDaysAgo: 44 },
    { userKey: 'mobei', joinedDaysAgo: 43 },
    { userKey: 'tang', joinedDaysAgo: 42 },
    { userKey: 'chenmo', joinedDaysAgo: 18 },
  ],
  restrainedMembers: [
    {
      userKey: 'chenmo',
      operatorKey: 'qiao',
      blocked: false,
      muted: true,
      restrainedDaysAgo: 5,
    },
  ],
  spaceCounters: [
    {
      key: '线索进度',
      aliases: ['clues'],
      displayName: '线索进度',
      value: 6,
      min: 0,
      max: 10,
      tags: ['团务'],
      referenceDocumentKey: 'clue-board',
    },
    {
      key: '警戒度',
      aliases: ['alert'],
      displayName: '租界巡捕警戒度',
      value: 3,
      min: 0,
      max: 6,
      tags: ['团务'],
    },
  ],
  characters: [
    {
      key: 'shenyan',
      name: '沈砚',
      ident: 'shenyan',
      aliases: ['沈', '砚'],
      description:
        '《江海晚报》社会版记者，随身带一本卷边的速记本和一只老式怀表。习惯先听完别人说话再动笔。',
      color: '#9c4221;#f6ad55',
      ownerKey: 'qiao',
      accessPolicy: 'Public',
      tags: ['调查员', '记者'],
      createdDaysAgo: 43,
      counters: [
        {
          key: 'HP',
          aliases: ['生命', '体力'],
          displayName: '生命值',
          value: 12,
          min: 0,
          max: 12,
          tags: ['核心'],
        },
        {
          key: 'SAN',
          aliases: ['理智'],
          displayName: '理智值',
          value: 62,
          min: 0,
          max: 65,
          tags: ['核心'],
        },
        {
          key: 'MP',
          aliases: ['魔法'],
          displayName: '魔法值',
          value: 12,
          min: 0,
          max: 12,
          tags: ['核心'],
        },
        {
          key: '侦查',
          aliases: ['spot'],
          displayName: '侦查',
          value: 70,
          min: 0,
          max: 99,
          tags: ['技能'],
        },
        {
          key: '图书馆使用',
          aliases: ['图书馆'],
          displayName: '图书馆使用',
          value: 65,
          min: 0,
          max: 99,
          tags: ['技能'],
        },
        { key: '心理学', displayName: '心理学', value: 55, min: 0, max: 99, tags: ['技能'] },
        {
          key: '幸运',
          aliases: ['luck'],
          displayName: '幸运',
          value: 50,
          min: 0,
          max: 99,
          tags: ['核心'],
        },
      ],
      extraScopes: [
        {
          purpose: 'gm_notes',
          ownerKey: 'yuzhou',
          accessPolicy: 'GameMaster',
          counters: [
            {
              key: '幕后怀疑度',
              displayName: '幕后势力注意度',
              value: 2,
              min: 0,
              max: 5,
              tags: ['KP暗记'],
            },
          ],
        },
      ],
    },
    {
      key: 'zhoumingche',
      name: '周明澈',
      ident: 'zhoumingche',
      aliases: ['周医生', '明澈'],
      description:
        '在法租界诊所坐诊的内科医生，曾在海轮上做过两年随船医官，对潮湿和煤油味格外敏感。',
      color: '#1f6f5c;#68d391',
      ownerKey: 'xunian',
      accessPolicy: 'Public',
      tags: ['调查员', '医生'],
      createdDaysAgo: 43,
      counters: [
        {
          key: 'HP',
          aliases: ['生命'],
          displayName: '生命值',
          value: 13,
          min: 0,
          max: 13,
          tags: ['核心'],
        },
        {
          key: 'SAN',
          aliases: ['理智'],
          displayName: '理智值',
          value: 64,
          min: 0,
          max: 70,
          tags: ['核心'],
        },
        { key: '急救', displayName: '急救', value: 75, min: 0, max: 99, tags: ['技能'] },
        { key: '医学', displayName: '医学', value: 65, min: 0, max: 99, tags: ['技能'] },
        { key: '话术', displayName: '话术', value: 50, min: 0, max: 99, tags: ['技能'] },
      ],
    },
    {
      key: 'liangshuning',
      name: '梁书宁',
      ident: 'liangshuning',
      aliases: ['书宁'],
      description: '旧书铺里的古籍修复师，熟悉纸张纤维、墨迹年代和城里几家老印书局的底细。',
      color: '#5b4b8a;#b794f4',
      ownerKey: 'mobei',
      accessPolicy: 'Public',
      tags: ['调查员', '古籍修复'],
      createdDaysAgo: 42,
      counters: [
        {
          key: 'HP',
          aliases: ['生命'],
          displayName: '生命值',
          value: 10,
          min: 0,
          max: 10,
          tags: ['核心'],
        },
        {
          key: 'SAN',
          aliases: ['理智'],
          displayName: '理智值',
          value: 54,
          min: 0,
          max: 60,
          tags: ['核心'],
        },
        { key: '历史', displayName: '历史', value: 70, min: 0, max: 99, tags: ['技能'] },
        { key: '潜行', displayName: '潜行', value: 45, min: 0, max: 99, tags: ['技能'] },
      ],
    },
    {
      key: 'luhuaian',
      name: '陆怀安',
      ident: 'luhuaian',
      aliases: ['陆'],
      description: '巡捕房留薪停职的探目，名义上休假，私下仍在查半年前失踪的老同事去向。',
      color: 'palette:blue',
      ownerKey: 'tang',
      accessPolicy: 'Secret',
      tags: ['调查员', '巡捕'],
      createdDaysAgo: 41,
      counters: [
        {
          key: 'HP',
          aliases: ['生命'],
          displayName: '生命值',
          value: 14,
          min: 0,
          max: 14,
          tags: ['核心'],
        },
        {
          key: 'SAN',
          aliases: ['理智'],
          displayName: '理智值',
          value: 60,
          min: 0,
          max: 60,
          tags: ['核心'],
        },
        { key: '手枪', displayName: '手枪', value: 65, min: 0, max: 99, tags: ['技能'] },
        { key: '侦查', displayName: '侦查', value: 55, min: 0, max: 99, tags: ['技能'] },
      ],
    },
    {
      key: 'fubo',
      name: '福伯',
      ident: 'fubo',
      aliases: ['当铺伙计'],
      description: '恒兴当铺干了三十年的老账房，耳朵有点背，但记性极好，认得街坊的每一手字。',
      color: 'palette:yellow',
      ownerKey: 'yuzhou',
      accessPolicy: 'Collaborative',
      tags: ['NPC', '白鸽巷'],
      createdDaysAgo: 40,
      counters: [{ key: '好感', displayName: '信任度', value: 2, min: 0, max: 5, tags: ['NPC'] }],
    },
    {
      key: 'chuanwuyuan',
      name: '黑衣船务员',
      ident: 'chuanwuyuan',
      aliases: ['船务员'],
      description: '只在雾夜出现在旧渡口栈桥尽头的无名男子，袖口总沾着江泥。',
      color: 'palette:grey',
      ownerKey: 'yuzhou',
      accessPolicy: 'GameMaster',
      accessChannelKey: 'archive-room',
      tags: ['NPC', '幕后'],
      createdDaysAgo: 39,
      counters: [{ key: 'HP', displayName: '生命值', value: 15, min: 0, max: 15 }],
    },
    {
      key: 'linqinghe',
      name: '林清河',
      ident: 'linqinghe',
      description: '备用调查员草稿：气象台抄报员，还在补全背景和技能点。',
      color: 'palette:green',
      ownerKey: 'qiao',
      accessPolicy: 'Personal',
      tags: ['备用卡'],
      createdDaysAgo: 20,
      counters: [{ key: 'HP', displayName: '生命值', value: 11, min: 0, max: 11 }],
    },
    {
      key: 'guchangqing',
      name: '顾长青',
      ident: 'guchangqing',
      description: '第零幕结束后因伤回乡休养的钟表匠，留下了修表工具箱给梁书宁。',
      color: '#718096;#cbd5e0',
      ownerKey: 'mobei',
      accessPolicy: 'Public',
      tags: ['调查员', '已退场'],
      archivedDaysAgo: 15,
      createdDaysAgo: 44,
      counters: [{ key: 'HP', displayName: '生命值', value: 5, min: 0, max: 11 }],
    },
  ],
  documents: [
    {
      key: 'district-guide',
      creatorKey: 'yuzhou',
      keywords: ['白鸽巷', '恒兴当铺', '旧渡口'],
      tags: ['背景', '地点'],
      accessPolicy: 'Public',
      revisions: [
        {
          operatorKey: 'yuzhou',
          title: '白鸽巷街区档案',
          text: '**白鸽巷**位于老城北与旧码头交界处，巷口是恒兴当铺，往东走两百步就是十年前荒废的**三号码头渡口**。',
          createdMinutesAgo: 32000,
        },
        {
          operatorKey: 'yuzhou',
          title: '白鸽巷街区档案',
          text: '**白鸽巷**位于老城北与旧码头交界处，巷口是恒兴当铺，往东走两百步就是十年前荒废的**三号码头渡口**。\n\n十月十七日夜里恒兴当铺起火，后院账房只抢出半本民国十六年以后的*典当底簿*，封皮背面留有潮湿的蓝印油迹。',
          createdMinutesAgo: 14000,
        },
      ],
    },
    {
      key: 'clue-board',
      creatorKey: 'qiao',
      keywords: ['船票', '底簿', '失火'],
      tags: ['线索', '协作'],
      accessPolicy: 'Collaborative',
      revisions: [
        {
          operatorKey: 'qiao',
          title: '已收集线索清单',
          text: '1. 恒兴当铺底簿夹页：三张**无日期船票**，印章为「永济轮渡」。\n2. 福伯证词：失火前一天傍晚，有个穿灰呢大衣的人来赎过一只铜铃。',
          createdMinutesAgo: 9000,
        },
        {
          operatorKey: 'mobei',
          title: '已收集线索清单',
          text: '1. 恒兴当铺底簿夹页：三张**无日期船票**，印章为「永济轮渡」。\n2. 福伯证词：失火前一天傍晚，有个穿灰呢大衣的人来赎过一只铜铃。\n3. 纸张鉴定（书宁）：船票用的是**民国八年前后停产的道林纸**，却盖着新油墨，说明印章还在有人使用。\n4. 报社剪报：民国八年十月十七日，永济号在白日大雾中响铃三声后失联。',
          createdMinutesAgo: 180,
        },
      ],
    },
    {
      key: 'lu-secret',
      creatorKey: 'tang',
      keywords: ['失踪', '巡捕房', '旧案'],
      tags: ['个人秘密'],
      accessPolicy: 'Secret',
      revisions: [
        {
          operatorKey: 'tang',
          title: '陆怀安的私下调查',
          text: '老陈失踪前最后一次出勤记录就是白鸽巷附近。卷宗在局里被压了下去，只剩一张手抄的码头值班表。',
          createdMinutesAgo: 18000,
        },
      ],
    },
    {
      key: 'kp-truth',
      creatorKey: 'yuzhou',
      keywords: ['真相', '时间线', '永济号'],
      tags: ['KP备忘'],
      accessPolicy: 'GameMaster',
      accessChannelKey: 'archive-room',
      revisions: [
        {
          operatorKey: 'yuzhou',
          title: 'KP 幕后真相与时间线',
          text: '民国八年沉没的「永济号」并非普通江难。当年幸存的账房把打捞上来的铜铃当在恒兴当铺，十年期满后，铃声在涨潮夜再次响起。\n\n- 警戒度达到 5 时，巡捕房会提前封锁三号码头。',
          createdMinutesAgo: 40000,
        },
      ],
    },
    {
      key: 'qiao-draft',
      creatorKey: 'qiao',
      keywords: ['采访', '提纲'],
      tags: ['个人笔记'],
      accessPolicy: 'Personal',
      revisions: [
        {
          operatorKey: 'qiao',
          title: '沈砚的采访提纲',
          text: '明天去报社资料室翻民国八年十月的江运版，重点核对「永济号」船长和乘客名单。',
          createdMinutesAgo: 1500,
        },
      ],
    },
    {
      key: 'old-relation-draft',
      creatorKey: 'yuzhou',
      keywords: ['草稿'],
      tags: ['归档'],
      accessPolicy: 'Public',
      archivedDaysAgo: 25,
      revisions: [
        {
          operatorKey: 'yuzhou',
          title: '初版人物关系草稿',
          text: '初版设定中四位调查员互不相识，后来改为已在同福茶馆有过照面，方便第一幕直接切入。',
          createdMinutesAgo: 55000,
        },
      ],
    },
  ],
  events: [
    {
      key: 'ev-qiao-admin',
      type: 'NewAdmin',
      receiverKey: 'qiao',
      payload: { by: 'yuzhou' },
      daysAgo: 40,
    },
    {
      key: 'ev-yuzhou-master',
      type: 'NewMaster',
      channelKey: 'main',
      receiverKey: 'yuzhou',
      payload: {},
      daysAgo: 45,
    },
  ],
  channels: [
    {
      key: 'main',
      name: '白鸽巷主线',
      topic: '第一幕至第三幕：同福茶馆、恒兴当铺、报社旧档与三号码头（默认 d100）',
      isPublic: true,
      defaultDiceType: 'd100',
      type: 'in_game',
      createdDaysAgo: 45,
      members: [
        { userKey: 'yuzhou', isMaster: true, joinedDaysAgo: 45 },
        { userKey: 'qiao', characterKey: 'shenyan', joinedDaysAgo: 44 },
        { userKey: 'xunian', characterKey: 'zhoumingche', joinedDaysAgo: 44 },
        { userKey: 'mobei', characterKey: 'liangshuning', joinedDaysAgo: 43 },
        { userKey: 'tang', characterKey: 'luhuaian', joinedDaysAgo: 42 },
      ],
      messages: [
        // ============================================================
        // 序场：同福茶馆碰头（420 ~ 356 分钟前）
        // ============================================================
        {
          key: 'zh-main-p01',
          senderKey: 'yuzhou',
          speakerName: 'KP',
          inGame: true,
          pinned: true,
          minutesAgo: 420,
          source:
            '**剧情摘要（1928年10月18日）**：恒兴当铺深夜走水后，底簿中夹出三张无日期的「永济轮渡」旧船票。调查员们先在同福茶馆碰头核对匿名便签，随后前往当铺后院、报社旧档，并于傍晚抵达三号码头。',
        },
        {
          key: 'zh-main-p02',
          senderKey: 'yuzhou',
          speakerName: 'KP',
          inGame: true,
          minutesAgo: 416,
          source:
            '民国十七年十月十八日，晨八时。秋雨从昨晚一直下到天亮，老城北同福茶馆二楼靠窗的方桌旁飘着茉莉花茶的热气。窗玻璃上蒙着一层白雾，楼下卖豆浆的铜锣声隔着雨帘显得发闷。',
        },
        {
          key: 'zh-main-p03',
          senderKey: 'qiao',
          characterKey: 'shenyan',
          minutesAgo: 413,
          source:
            '.me 把湿漉漉的礼帽挂在椅背上，从口袋里摸出一张皱巴巴的牛皮纸便签推到桌子正中，「各位，昨晚半夜门缝里塞进来的，看看是不是跟你们收到的一模一样。」',
        },
        {
          key: 'zh-main-p04',
          senderKey: 'xunian',
          characterKey: 'zhoumingche',
          minutesAgo: 410,
          source:
            '周明澈把刚端上来的蟹壳黄往旁边挪了半寸，免得油渍沾上纸边，低头扫了一眼便签上的字：「*白鸽巷恒兴当铺后院，趁水未干前去看底簿*——字迹跟我诊所门下那张一模一样，连『簿』字少了一点都分毫不差。」',
        },
        {
          key: 'zh-main-p05',
          senderKey: 'mobei',
          characterKey: 'liangshuning',
          minutesAgo: 407,
          source:
            '「我那张是天没亮时插在书铺门环上的。」梁书宁戴上玳瑁框眼镜，捏着两张便签对着窗光比了比，「用的是最便宜的毛边账纸，蘸水钢笔写得太急，墨水都洇透了背面，写字的人当时八成手在抖。」',
        },
        {
          key: 'zh-main-p06',
          senderKey: 'tang',
          characterKey: 'luhuaian',
          minutesAgo: 404,
          source:
            '陆怀安靠在楼梯口那侧的椅子上，没急着动筷子，只是把茶杯转了半圈：「昨晚两点半，白鸽巷那边确实响过消防铃。我正好路过北口，火只烧了恒兴当铺前堂半间铺面，扑得很快，像是有人故意把火引在门板附近。」',
        },
        {
          key: 'zh-main-p07',
          senderKey: 'qiao',
          characterKey: 'shenyan',
          minutesAgo: 401,
          source:
            '「故意引在前堂？」沈砚翻开速记本，笔尖顿了顿，「那写信的人是想支开伙计，还是怕我们去晚了东西被烧没了？」',
        },
        {
          key: 'zh-main-p08',
          senderKey: 'tang',
          characterKey: 'luhuaian',
          minutesAgo: 398,
          source:
            '「谁知道呢。但巡捕房今天一早居然没派人封巷口，这就已经够反常了。」陆怀安抬眼看向沈砚，「报社早班有收到恒兴当铺的失火简讯吗？」',
        },
        {
          key: 'zh-main-p09',
          senderKey: 'qiao',
          characterKey: 'shenyan',
          minutesAgo: 395,
          source:
            '「压根没见报，连夜班排版的都只说城北烧了一堆旧木箱。」沈砚合上本子，「更巧的是，送信的人挑了咱们四个——记者、医生、修古籍的，还有陆探目。这搭配未免太讲究了点。」',
        },
        {
          key: 'zh-main-p10',
          senderKey: 'xunian',
          characterKey: 'zhoumingche',
          minutesAgo: 392,
          source:
            '「讲究归讲究，这顿早茶总得趁热吃。」周明澈夹起一块蟹壳黄，语气平淡，「我上午十点前诊所没预约，顺路走一趟白鸽巷倒不耽误事。不过书宁，你昨天是不是提过恒兴当铺当年收过一批老码头流出来的杂物？」',
        },
        {
          key: 'zh-main-p11',
          senderKey: 'mobei',
          characterKey: 'liangshuning',
          minutesAgo: 389,
          source: '.ra 历史 回想恒兴当铺与旧城北码头的渊源',
          rollMatcher: (results) => results[0]?.type === 'CocRoll' && results[0].value <= 70,
        },
        {
          key: 'zh-main-p12',
          senderKey: 'yuzhou',
          speakerName: 'KP',
          inGame: true,
          minutesAgo: 386,
          source:
            '成功。书宁很快想起，恒兴当铺早年专做跑江水手和码头账房的典当生意。民国八年秋天三号码头停运前后，不少船行倒闭，押在恒兴的死当堆满了整间耳房，其中就有**永济轮渡**清账时留下的一批船票和铜器。',
        },
        {
          key: 'zh-main-p13',
          senderKey: 'mobei',
          characterKey: 'liangshuning',
          minutesAgo: 383,
          source:
            '「对！我师父顾长青以前还去恒兴淘过一只沉船打捞上来的黄铜船钟。他说那间当铺的账房福伯记性极好，十几年前谁当过什么都报得出来。」',
        },
        {
          key: 'zh-main-p14',
          senderKey: 'qiao',
          inGame: false,
          minutesAgo: 380,
          source: '（哈哈哈顺手 cue 到了墨北那张已归档的老卡顾长青！）',
        },
        {
          key: 'zh-main-p15',
          senderKey: 'mobei',
          inGame: false,
          minutesAgo: 378,
          source: '师父虽然退场回乡养伤了，但工具箱和八卦精神永存（x',
        },
        {
          key: 'zh-main-p16',
          senderKey: 'yuzhou',
          speakerName: '茶馆跑堂',
          inGame: true,
          minutesAgo: 374,
          source:
            '.as 茶馆跑堂; 提着长嘴铜壶过来续水，顺口搭腔道：「几位客官聊白鸽巷呐？昨儿半夜恒兴当铺可吓人了，火还没烧透，巷子里就一股子臭鱼烂虾加江泥的味儿，大清早保洁扫了好几桶黑泥浆呢。」',
        },
        {
          key: 'zh-main-p17',
          senderKey: 'xunian',
          characterKey: 'zhoumingche',
          minutesAgo: 371,
          source:
            '「救火用的明明是街口水龙头的自来水，哪来的江泥？」周明澈端着茶杯的手微微一停，朝陆怀安递了个眼神。',
        },
        {
          key: 'zh-main-p18',
          senderKey: 'tang',
          characterKey: 'luhuaian',
          minutesAgo: 368,
          source:
            '陆怀安掏出两枚铜板放在桌上结了茶钱，起身掸了掸风衣下摆：「走吧，再拖下去，真等雨水把地冲干净，什么也看不出来了。」',
        },
        {
          key: 'zh-main-p19',
          senderKey: 'yuzhou',
          speakerName: 'KP',
          inGame: true,
          minutesAgo: 364,
          source:
            '四人撑起油纸伞拐进白鸽巷。青石板路低洼处积着浑浊的雨水，越靠近巷尾的恒兴当铺，空气里那股焦木味就越浓。铺面招牌熏黑了半边，门板虚掩着，一位戴瓜皮帽的瘦小老人正蹲在门槛边收拾湿透的算盘。',
        },
        {
          key: 'zh-main-p20',
          senderKey: 'xunian',
          characterKey: 'zhoumingche',
          minutesAgo: 360,
          source: '.ra 话术 上前礼貌搭话，说明是顾长青介绍过来看看旧典当单据的',
          rollMatcher: (results) => results[0]?.type === 'CocRoll' && results[0].value <= 50,
        },
        {
          key: 'zh-main-p21',
          senderKey: 'yuzhou',
          speakerName: '福伯',
          characterKey: 'fubo',
          minutesAgo: 356,
          source:
            '「哦，是老顾的徒弟和朋友啊……」福伯眯着眼打量了梁书宁片刻，长叹一声推开侧门，「前堂黑黢黢的没法落脚，几位要问旧账，先随我到后院账房坐吧。昨夜亏得抢出半本底簿来。」',
        },

        // ============================================================
        // 第一场：恒兴当铺后院勘查（340 ~ 256 分钟前）
        // ============================================================
        {
          key: 'zh-main-02',
          senderKey: 'yuzhou',
          speakerName: 'KP',
          inGame: true,
          minutesAgo: 340,
          source:
            '细雨顺着焦黑的檐角滴下来，打在石阶上发出沉闷的响声。后院门半掩着，空气里混着湿木炭、陈纸和一丝若有若无的*江水腥气*。方桌上摊着那半本被救出来的典当底簿，旁边压着三张淡蓝色的旧船票。',
        },
        {
          key: 'zh-main-03',
          senderKey: 'qiao',
          characterKey: 'shenyan',
          minutesAgo: 336,
          source: '.me 把伞靠在门框边，掏出手帕垫着指尖，小心翼翼地翻开那半本底簿。',
        },
        {
          key: 'zh-main-04',
          senderKey: 'qiao',
          characterKey: 'shenyan',
          minutesAgo: 333,
          source: '.st show',
        },
        {
          key: 'zh-main-05',
          senderKey: 'qiao',
          characterKey: 'shenyan',
          minutesAgo: 330,
          source:
            '「福伯，昨儿傍晚来赎东西的那位客人，当票存根还在这一本里吗？」先看一眼账页边缘有没有奇怪的记号。',
        },
        {
          key: 'zh-main-06',
          senderKey: 'qiao',
          characterKey: 'shenyan',
          minutesAgo: 327,
          source: '.ra 侦查 检查典当底簿的夹页和焦痕',
          rollMatcher: (results) =>
            results[0]?.type === 'CocRoll' && results[0].value <= 35 && results[0].value > 14,
        },
        {
          key: 'zh-main-07',
          senderKey: 'yuzhou',
          speakerName: 'KP',
          inGame: true,
          minutesAgo: 324,
          source:
            '困难成功。你很快注意到民国十六年冬月的那一页被人整张撕掉了，但装订线里还卡着一角**淡蓝色的船票纸边**——而且这页纸上的墨迹晕开得不像救火时泼的水，更像是被盐水浸过。',
        },
        {
          key: 'zh-main-08',
          senderKey: 'yuzhou',
          speakerName: 'KP',
          inGame: true,
          minutesAgo: 320,
          source:
            '.h(@qiao) 你低头凑近装订线时，发现纸角背面用极细的铅笔写着一个报社同行都眼熟的缩写——**「陈·三号码头」**。',
        },
        {
          key: 'zh-main-09',
          senderKey: 'yuzhou',
          speakerName: '福伯',
          characterKey: 'fubo',
          minutesAgo: 316,
          source:
            '「在的在的……哎，怎么少了一页？昨儿那位灰呢大衣先生来得急，只说要取当年寄在这里的一只铜铃，可我翻遍了柜子也没找着那号的当票。」',
        },
        {
          key: 'zh-main-10',
          senderKey: 'mobei',
          characterKey: 'liangshuning',
          minutesAgo: 312,
          source:
            '「等等，让我看看那三张船票的纸。」书宁凑到窗边借着天光捻了一下票角，「这种泛黄但不发脆的道林纸，城里印书局早在民国九年就停用了，可上面的蓝印油还带着松节油味。」',
        },
        {
          key: 'zh-main-11',
          senderKey: 'mobei',
          characterKey: 'liangshuning',
          minutesAgo: 309,
          folded: true,
          source: '.r d100 不小心按错指令了，这句折起来',
        },
        {
          key: 'zh-main-12',
          senderKey: 'xunian',
          characterKey: 'zhoumingche',
          minutesAgo: 306,
          source:
            '.me 俯下身闻了闻桌角那滩尚未干透的水渍，眉头微皱，「这不是普通井水。带着股咸腥味，像是涨潮时江口倒灌进来的水。」',
        },
        {
          key: 'zh-main-13',
          senderKey: 'qiao',
          inGame: false,
          minutesAgo: 303,
          source: '（场外问一句：福伯说话的时候神色慌张吗？我想过个心理学试试。）',
        },
        {
          key: 'zh-main-14',
          senderKey: 'yuzhou',
          inGame: false,
          minutesAgo: 301,
          source: '可以，而且你刚才已经拿到纸角线索，我给你一个奖励骰，掷 `cocb 心理学`。',
        },
        {
          key: 'zh-main-15',
          senderKey: 'qiao',
          characterKey: 'shenyan',
          minutesAgo: 298,
          source: '.r cocb 心理学 观察福伯的神态',
          rollMatcher: (results) =>
            results[0]?.type === 'CocRoll' && results[0].value <= 55 && results[0].value > 27,
        },
        {
          key: 'zh-main-16',
          senderKey: 'yuzhou',
          speakerName: 'KP',
          inGame: true,
          minutesAgo: 294,
          rev: 2,
          editedMinutesAgo: 292,
          source:
            '福伯没有撒谎，但他确实在刻意回避提起**后院枯井**的方向。每次说到「铜铃」两个字，他的眼角总会往窗外井台瞟一下。',
        },
        {
          key: 'zh-main-17',
          senderKey: 'tang',
          characterKey: 'luhuaian',
          minutesAgo: 290,
          source:
            '「井台？」陆怀安把手插进风衣口袋，目光隔着雨帘落在院子角落那口盖着木板的砖井，「昨晚起火的时候，救火队有没有从那口井里打水？」',
        },
        {
          key: 'zh-main-18',
          senderKey: 'yuzhou',
          speakerName: '当铺老掌柜',
          inGame: true,
          minutesAgo: 286,
          source:
            '.as 当铺老掌柜; 「那井早枯了五六年啦，各位先生千万别掀那块板子，上头全是朽钉，当心扎了手！」',
        },
        {
          key: 'zh-main-19',
          senderKey: 'mobei',
          characterKey: 'liangshuning',
          minutesAgo: 282,
          source: '.r cocp 潜行 趁老掌柜去前堂招呼人时绕到井台边看看',
          rollMatcher: (results) => results[0]?.type === 'CocRoll' && results[0].value > 45,
        },
        {
          key: 'zh-main-20',
          senderKey: 'yuzhou',
          speakerName: 'KP',
          inGame: true,
          minutesAgo: 278,
          source:
            '雨地湿滑，你刚绕过廊柱，鞋底就踩断了一截烧焦的木椽，发出清脆的「咔嚓」一声。与此同时，井板缝隙里忽然传来一声极其低沉的*铜铃余震*——明明没有风，井口却涌出一股刺骨的寒气。沈砚靠得最近，先过一次理智检定。',
        },
        {
          key: 'zh-main-21',
          senderKey: 'qiao',
          characterKey: 'shenyan',
          minutesAgo: 274,
          source: '.ra SAN 井下传来的异样铃声',
          rollMatcher: (results) => results[0]?.type === 'CocRoll' && results[0].value > 62,
        },
        {
          key: 'zh-main-22',
          senderKey: 'yuzhou',
          speakerName: 'KP',
          inGame: true,
          minutesAgo: 271,
          source:
            '检定失败。那声音不像是敲在空气里，倒像是隔着浑浊江水直接撞在耳膜上；沈砚一恍神，手背蹭过门框焦黑的铁栓划开了一道口子。扣 `1d4` 理智（这里算 4 点），另外划伤扣 1 点生命、心神微耗 1 点魔法。',
        },
        {
          key: 'zh-main-23',
          senderKey: 'qiao',
          characterKey: 'shenyan',
          minutesAgo: 268,
          source: '.st san-4',
        },
        {
          key: 'zh-main-24',
          senderKey: 'qiao',
          characterKey: 'shenyan',
          minutesAgo: 266,
          source: '.st hp-1 mp-1',
        },
        {
          key: 'zh-main-25',
          senderKey: 'xunian',
          characterKey: 'zhoumingche',
          minutesAgo: 264,
          fractionalAfterPrev: true,
          source:
            '「别碰井板！」周明澈快步走过去拉住沈砚的手腕，掏出随身纱布先帮他按住手背的擦伤。',
        },
        {
          key: 'zh-main-26',
          senderKey: 'tang',
          characterKey: 'luhuaian',
          minutesAgo: 261,
          source:
            '陆怀安没退，反而蹲下半步借着手电光往井板缝里扫了一眼。井壁内侧三尺高的砖缝里，赫然卡着一根被水泡发白的麻绳头。',
        },
        {
          key: 'zh-main-27',
          senderKey: 'qiao',
          characterKey: 'shenyan',
          minutesAgo: 256,
          source:
            '「多谢周医生……没事，只是刚才耳边突然嗡了一下。」沈砚稳了稳呼吸，把那角撕下的蓝纸收进怀表内袋，「老掌柜已经往这边回来了，我们先撤出去，去报社资料室查民国八年十月的旧报纸。」',
        },

        // ============================================================
        // 第二场：报社资料室与街头尾随（242 ~ 152 分钟前）
        // ============================================================
        {
          key: 'zh-main-a2-01',
          senderKey: 'yuzhou',
          speakerName: 'KP',
          inGame: true,
          minutesAgo: 242,
          source:
            '中午时分，雨势略小。四人离开白鸽巷，在报社斜对面的面摊前稍歇。周明澈顺手替沈砚把刚才被焦铁栓划破的手背重新清创包扎。',
        },
        {
          key: 'zh-main-a2-02',
          senderKey: 'xunian',
          characterKey: 'zhoumingche',
          minutesAgo: 239,
          source: '.ra 急救 清理伤口并重新包扎沈砚的手背',
          rollMatcher: (results) => results[0]?.type === 'CocRoll' && results[0].value <= 75,
        },
        {
          key: 'zh-main-a2-03',
          senderKey: 'yuzhou',
          speakerName: 'KP',
          inGame: true,
          minutesAgo: 236,
          source: '干净利落的包扎。酒精棉擦过时微微刺痛，但很快止了血，沈砚回复 1 点生命值。',
        },
        {
          key: 'zh-main-a2-04',
          senderKey: 'qiao',
          characterKey: 'shenyan',
          minutesAgo: 234,
          source: '.st hp+1',
        },
        {
          key: 'zh-main-a2-05',
          senderKey: 'qiao',
          characterKey: 'shenyan',
          minutesAgo: 231,
          source:
            '「趁这会儿没人，给你们看个东西。」沈砚压低声音，从怀表夹层里抖出那枚极小的蓝纸角，「装订线背面写着『陈·三号码头』。陆探目，这会不会和你之前提过的那位失踪同事有关？」',
        },
        {
          key: 'zh-main-a2-06',
          senderKey: 'tang',
          characterKey: 'luhuaian',
          minutesAgo: 228,
          source:
            '陆怀安盯着那几个小得几乎看不清的铅笔字，指节无意识地敲了下桌面：「老陈习惯在出外勤前把去向简写在烟盒或纸角上。他失踪那天，值班表排的正好是老城北一带。」',
        },
        {
          key: 'zh-main-a2-07',
          senderKey: 'mobei',
          characterKey: 'liangshuning',
          minutesAgo: 224,
          source:
            '「那我们更该先去《江海晚报》的资料室了。民国八年永济号出事那会儿，各家报纸肯定留过底片和船客名单。」',
        },
        {
          key: 'zh-main-a2-08',
          senderKey: 'yuzhou',
          speakerName: 'KP',
          inGame: true,
          minutesAgo: 218,
          source:
            '《江海晚报》的资料室在三楼走廊尽头，满屋都是油墨、樟脑球和旧报纸发脆的气味。管理员跟沈砚熟识，丢下一串铜钥匙便下楼吃饭去了。书架最顶层整齐码着民国八年十月的合订本。',
        },
        {
          key: 'zh-main-a2-09',
          senderKey: 'qiao',
          characterKey: 'shenyan',
          minutesAgo: 215,
          source: '.ra 图书馆使用 翻找民国八年十月江运版关于「永济号」的报道',
          rollMatcher: (results) => results[0]?.type === 'CocRoll' && results[0].value <= 65,
        },
        {
          key: 'zh-main-a2-10',
          senderKey: 'yuzhou',
          speakerName: 'KP',
          inGame: true,
          minutesAgo: 211,
          source:
            '你很快在民国八年十月十九日的第三版右下角找到一则不起眼的豆腐块：**《永济轮渡大雾失联，仅账房一人获救》**。报道称，十七日傍晚江面突降浓雾，岸上码头工人听见江心连响三声铜铃，随后船影全无；次日清晨只有随船账房抱着一只木箱漂回三号码头，从此疯癫失语。',
        },
        {
          key: 'zh-main-a2-11',
          senderKey: 'mobei',
          characterKey: 'liangshuning',
          minutesAgo: 207,
          source:
            '.me 戴上手套，小心地抽出夹在合订本内页里的一张泛黄银盐照片——似乎是当年未刊登的现场底片洗印件。',
        },
        {
          key: 'zh-main-a2-12',
          senderKey: 'yuzhou',
          speakerName: 'KP',
          inGame: true,
          minutesAgo: 203,
          source:
            '照片拍的是雾气散去后的三号码头栈桥。前景是几名打捞水手，但在画面最边缘浑浊的江水倒影里，却清晰地映出一排**站在水面之下的乘客剪影**——每一个人手里都举着一张船票，脖子扭向镜头这边。梁书宁离得最近，过一次理智检定。',
        },
        {
          key: 'zh-main-a2-13',
          senderKey: 'mobei',
          characterKey: 'liangshuning',
          minutesAgo: 200,
          source: '.ra SAN 端详未刊登的码头底片照片',
          rollMatcher: (results) => results[0]?.type === 'CocRoll' && results[0].value > 54,
        },
        {
          key: 'zh-main-a2-14',
          senderKey: 'yuzhou',
          speakerName: 'KP',
          inGame: true,
          minutesAgo: 197,
          source:
            '失败。照片表面仿佛渗出一层冰凉的湿气，书宁下意识把照片扣回桌面，胸口闷得发慌。理智扣 `1d3`（这里算 2 点）。',
        },
        {
          key: 'zh-main-a2-15',
          senderKey: 'mobei',
          characterKey: 'liangshuning',
          minutesAgo: 195,
          source: '.st san-2',
        },
        {
          key: 'zh-main-a2-16',
          senderKey: 'mobei',
          characterKey: 'liangshuning',
          minutesAgo: 192,
          source:
            '「这、这底片不是重曝……」梁书宁摘下眼镜揉了揉眉心，声音发紧，「你看水面波纹的折射，那些影子是在水下冲着栈桥站着的。」',
        },
        {
          key: 'zh-main-a2-17',
          senderKey: 'xunian',
          characterKey: 'zhoumingche',
          minutesAgo: 189,
          source:
            '周明澈把照片翻过来，指着背面一行模糊的钢笔备注：「这里写着获救账房的名字——**吴顺福**。等等，恒兴当铺那位老账房叫什么来着？」',
        },
        {
          key: 'zh-main-a2-18',
          senderKey: 'qiao',
          characterKey: 'shenyan',
          minutesAgo: 186,
          source:
            '「福伯！」沈砚猛地合上合订本，「怪不得他对枯井讳莫如深！民国八年十月十七日沉船，昨天正好也是十月十七日——整整十年期满！」',
        },
        {
          key: 'zh-main-a2-19',
          senderKey: 'xunian',
          inGame: false,
          minutesAgo: 183,
          source: '（卧槽，吴顺福 = 福伯，这下全串起来了！）',
        },
        {
          key: 'zh-main-a2-20',
          senderKey: 'tang',
          inGame: false,
          minutesAgo: 181,
          source: '我就说那老头眼神不对劲，刚才差点被他糊弄过去。',
        },
        {
          key: 'zh-main-a2-21',
          senderKey: 'yuzhou',
          speakerName: 'KP',
          inGame: true,
          minutesAgo: 178,
          source:
            '就在你们整理剪报时，窗外街对面的屋檐下闪过一抹湿漉漉的灰呢大衣衣角。陆怀安一直留意着楼下动静，掷一次侦查。',
        },
        {
          key: 'zh-main-a2-22',
          senderKey: 'tang',
          characterKey: 'luhuaian',
          minutesAgo: 175,
          source: '.ra 侦查 观察报社对街屋檐下的可疑身影',
          rollMatcher: (results) => results[0]?.type === 'CocRoll' && results[0].value <= 55,
        },
        {
          key: 'zh-main-a2-23',
          senderKey: 'yuzhou',
          speakerName: 'KP',
          inGame: true,
          minutesAgo: 172,
          source:
            '你一眼认出那人的步态——虽然穿着灰呢大衣、帽檐压得很低，但走路时右肩微微前倾，袖口沾着一圈新鲜的江滩淤泥。他抬头往三楼资料室的窗户望了一眼，随即转身钻进通往码头的窄巷。',
        },
        {
          key: 'zh-main-a2-24',
          senderKey: 'tang',
          characterKey: 'luhuaian',
          minutesAgo: 171,
          source:
            '「有人盯梢，往码头去了。」陆怀安一把抄起椅背上的雨衣，「他袖口全是泥，十有八九就是昨晚去当铺找铜铃的那个。」',
        },
        // ============================================================
        // 第二场（续）：雨巷拦路与福伯吐实（170 ~ 146 分钟前）
        // ============================================================
        {
          key: 'zh-main-a2b-01',
          senderKey: 'yuzhou',
          speakerName: 'KP',
          inGame: true,
          minutesAgo: 170,
          source:
            '四人匆匆跑下报社木楼梯，刚冲进飘着冷雨的窄巷，迎面却撞上一顶歪斜的黑布伞——浑身湿透的福伯正扶着砖墙大口喘气，手里死死攥着一只包着油布的小长方盒。',
        },
        {
          key: 'zh-main-a2b-02',
          senderKey: 'qiao',
          characterKey: 'shenyan',
          minutesAgo: 169,
          source:
            '「福伯？您怎么一路追到报社来了？」沈砚顺手扶住老人发抖的胳膊，把伞往他头顶偏了偏。',
        },
        {
          key: 'zh-main-a2b-03',
          senderKey: 'yuzhou',
          speakerName: '福伯',
          characterKey: 'fubo',
          minutesAgo: 168,
          source:
            '「沈先生、书宁少爷……拦住他！刚才我回后院掀井板看了一眼，那只沉在干井底下的铜铃不见了！」福伯嘴唇哆嗦得几乎说不成句，「昨晚走水根本不是意外，是那东西顺着下水暗沟摸进白鸽巷来的！」',
        },
        {
          key: 'zh-main-a2b-04',
          senderKey: 'xunian',
          characterKey: 'zhoumingche',
          minutesAgo: 167,
          source:
            '周明澈迅速帮老人顺了顺气，目光却沉了下来：「吴顺福老先生，民国八年永济号那场雾灾，您是唯一活下来的账房吧？我们在报社旧报纸里看到您的名字了。」',
        },
        {
          key: 'zh-main-a2b-05',
          senderKey: 'yuzhou',
          speakerName: 'KP',
          inGame: true,
          minutesAgo: 166,
          source:
            '听到「吴顺福」三个字，福伯整个人像被抽走了脊梁似的靠在湿墙上，久久没出声。雨点顺着巷口铁皮雨棚噼啪砸落。',
        },
        {
          key: 'zh-main-a2b-06',
          senderKey: 'mobei',
          characterKey: 'liangshuning',
          minutesAgo: 165,
          source:
            '「福伯，我师父顾长青说过，您不是贪财害命的人。」梁书宁放轻声音，「可那张底片、那三张船票，还有失踪的陈巡捕……您要是再瞒着，今晚三号码头还得再添人命。」',
        },
        {
          key: 'zh-main-a2b-07',
          senderKey: 'mobei',
          characterKey: 'liangshuning',
          minutesAgo: 164,
          source: '.r cocb 历史 结合当年永济号清账旧闻宽慰并追问福伯',
          rollMatcher: (results) => results[0]?.type === 'CocRoll' && results[0].value <= 70,
        },
        {
          key: 'zh-main-a2b-08',
          senderKey: 'yuzhou',
          speakerName: '福伯',
          characterKey: 'fubo',
          minutesAgo: 163,
          source:
            '福伯闭了闭眼，把怀里那个油布盒子塞进梁书宁手里：「……当年永济号根本不是撞了暗礁。大雾起来那会儿，船头不知从哪漂来一只拴着红绳的白铜小铃，大副贪玩捡上来摇了两下，江面立马结出一层冰碴子。」',
        },
        {
          key: 'zh-main-a2b-09',
          senderKey: 'yuzhou',
          speakerName: '福伯',
          characterKey: 'fubo',
          minutesAgo: 162,
          source:
            '「整船三十多号人，连喊都没来得及喊就全僵在了甲板上。我躲在账房铁皮柜后头捂着耳朵，趁船身倾斜抱住救生箱滚下江，漂回岸时才发现那只铃铛不知怎么卡在了箱缝里……」',
        },
        {
          key: 'zh-main-a2b-10',
          senderKey: 'tang',
          characterKey: 'luhuaian',
          minutesAgo: 161,
          source:
            '「所以您不敢扔回江里，也不敢毁掉，干脆写成一笔十年的死当锁进恒兴当铺？」陆怀安眼神锐利，「那今年春天来找过您的那个巡捕——陈志明，是不是也问过您这事？」',
        },
        {
          key: 'zh-main-a2b-11',
          senderKey: 'yuzhou',
          speakerName: '福伯',
          characterKey: 'fubo',
          minutesAgo: 160,
          source:
            '「陈巡捕是个好人……」福伯抹了把脸上的雨水，「半年前三号码头半夜老有人听见铃声，他顺藤摸瓜找到当铺来。我怕连累他，没敢把铜铃拿给他看，只把三张当年没撕角的旧船票塞给了他当信物，叮嘱他千万别在涨潮夜上栈桥。」',
        },
        {
          key: 'zh-main-a2b-12',
          senderKey: 'qiao',
          characterKey: 'shenyan',
          minutesAgo: 159,
          source: '「等等——昨晚塞进我们四家门缝里的牛皮纸便签，是您写的？」沈砚挑起眉。',
        },
        {
          key: 'zh-main-a2b-13',
          senderKey: 'yuzhou',
          speakerName: '福伯',
          characterKey: 'fubo',
          minutesAgo: 158,
          source:
            '「是我……老掌柜不让我声张，我又认得老顾的徒弟、晚报的沈记者，还有陈巡捕生前常提的陆探目，实在没别的法子了。」福伯指着油布盒，「里头是当年压铃用的**旧蜡封和铅坠**，老道士当年交代过，只要不让铃铛浸着江水响满三声，船就靠不了岸！」',
        },
        {
          key: 'zh-main-a2b-14',
          senderKey: 'xunian',
          characterKey: 'zhoumingche',
          minutesAgo: 157,
          source:
            '「难怪刚才验水渍时一股江口咸腥味。」周明澈接过油布盒掂了掂，里面沉甸甸地裹着一块灰黑色铅块和两卷封蜡绳，「书宁，你熟悉修补器物，这铅坠和蜡封收好，万一抢下铃铛，直接封死铃舌。」',
        },
        {
          key: 'zh-main-a2b-15',
          senderKey: 'mobei',
          characterKey: 'liangshuning',
          minutesAgo: 156,
          source:
            '.me 郑重点头，把油布盒紧紧塞进帆布挎包最里层，「福伯，您先去报社传达室烤烤火，千万别一个人回当铺了。」',
        },
        {
          key: 'zh-main-a2b-16',
          senderKey: 'qiao',
          inGame: false,
          minutesAgo: 155,
          source: '（KP 这段把所有伏笔一下拧紧了，好喜欢！我们现在直接冲三号码头！）',
        },
        {
          key: 'zh-main-a2b-17',
          senderKey: 'tang',
          inGame: false,
          minutesAgo: 154,
          source:
            '老陈拿了三张船票当信物，然后昨晚又回到当铺底簿里……那刚才盯梢的十有八九就是那艘船的「验票人」。',
        },
        {
          key: 'zh-main-a2b-18',
          senderKey: 'xunian',
          inGame: false,
          minutesAgo: 153,
          source: '顺手把药箱里备用的乙醚瓶也摸到外衣兜里，万一近身缠斗还能派上用场。',
        },
        {
          key: 'zh-main-a2b-19',
          senderKey: 'yuzhou',
          inGame: false,
          minutesAgo: 152,
          source: '好，乙醚瓶记下了！大家安顿好福伯，立刻沿江边小路往三号码头赶。',
        },
        {
          key: 'zh-main-a2b-20',
          senderKey: 'yuzhou',
          speakerName: 'KP',
          inGame: true,
          minutesAgo: 151,
          source:
            '安顿好惊魂未定的福伯后，四人冒雨穿过城北货栈区，一路小跑赶向江岸。远远望去，灰白色的江雾已经越过防浪堤，顺着石阶漫进街口。',
        },
        {
          key: 'zh-main-a2b-21',
          senderKey: 'qiao',
          characterKey: 'shenyan',
          minutesAgo: 150,
          source:
            '「风向变了。」沈砚抹了一把镜片上的雨珠，加快脚步，「刚才还是陆风，现在江风往城里倒灌——潮水马上就要漫上旧栈桥了。」',
        },
        {
          key: 'zh-main-a2b-22',
          senderKey: 'mobei',
          characterKey: 'liangshuning',
          minutesAgo: 149,
          source: '「前面路口有人在收渔网，问问他刚才穿灰呢大衣的人往哪边走了！」',
        },
        {
          key: 'zh-main-a2-25',
          senderKey: 'yuzhou',
          speakerName: '老船工',
          inGame: true,
          minutesAgo: 148,
          source:
            '.as 老船工; 路口修补渔网的老船工朝东边努了努嘴：「找刚才那穿长衣裳的？他往三号码头旧栈桥去了，走路连水洼都不溅响，邪门得很。」',
        },
        {
          key: 'zh-main-a2-26',
          senderKey: 'qiao',
          characterKey: 'shenyan',
          minutesAgo: 147,
          source:
            '「老伯，借问一句，今晚江口几点涨满潮？」沈砚掏出怀表看了看指针，已经快下午五点了。',
        },
        {
          key: 'zh-main-a2-27',
          senderKey: 'yuzhou',
          speakerName: '老船工',
          inGame: true,
          minutesAgo: 146,
          source:
            '.as 老船工; 「酉时三刻，也就是六点不到！这天阴沉沉的，雾起来得早，各位后生要是没事，千万别往三号码头那排烂木桩子上踩。」',
        },
        {
          key: 'zh-main-a2-28',
          senderKey: 'xunian',
          characterKey: 'zhoumingche',
          minutesAgo: 145,
          source:
            '「还有不到一小时涨潮。」周明澈检查了一下医药箱里的手电筒和急救包，「现在回去叫人来不及，而且巡捕房那边陆探目也说靠不住。我们四个一起过去，彼此有个照应。」',
        },

        // ============================================================
        // 第三场：暮色三号码头旧栈桥（144 ~ 16 分钟前）
        // ============================================================
        {
          key: 'zh-main-a3-01',
          senderKey: 'yuzhou',
          speakerName: 'KP',
          inGame: true,
          minutesAgo: 144,
          source:
            '下午五点二十分，天色已经沉得像入夜。三号码头荒废了十年，铁栅栏门锈得只剩半扇，歪斜地挂在砖柱上。浑浊的江水拍打着长满青苔的木桩，乳白色的浓雾正沿着江面缓缓漫上栈桥。',
        },
        {
          key: 'zh-main-a3-02',
          senderKey: 'tang',
          characterKey: 'luhuaian',
          minutesAgo: 140,
          source:
            '.me 放轻脚步走在最前，右手虚按在风衣内袋的勃朗宁手枪柄上，朝身后打了个噤声的手势。',
        },
        {
          key: 'zh-main-a3-03',
          senderKey: 'yuzhou',
          speakerName: 'KP',
          inGame: true,
          minutesAgo: 136,
          source:
            '栈桥尽头的候船亭亮着一盏发绿的旧煤油风灯。风灯底下站着一个穿黑呢制服的高瘦男子，手里正用麻绳系着一只沾满焦灰的**白铜小铃**，准备垂进江水里。',
        },
        {
          key: 'zh-main-a3-04',
          senderKey: 'yuzhou',
          speakerName: 'KP',
          inGame: true,
          minutesAgo: 133,
          source:
            '.h(@tang) 借着风灯摇晃的微光，你看见候船亭长椅的木缝里卡着半枚被踩弯的黄铜徽章——上面的编号正是**老陈的巡捕证号**。',
        },
        {
          key: 'zh-main-a3-05',
          senderKey: 'tang',
          characterKey: 'luhuaian',
          minutesAgo: 130,
          source:
            '陆怀安呼吸骤然一沉，二话不说拔枪指向风灯下那道背影：「站住！手从绳子上拿开——巡捕房陈志明人在哪儿？」',
        },
        {
          key: 'zh-main-a3-06',
          senderKey: 'yuzhou',
          speakerName: '黑衣船务员',
          characterKey: 'chuanwuyuan',
          minutesAgo: 126,
          source:
            '那人缓缓转过身，帽檐下是一张苍白得毫无血色的脸，嘴唇发紫，说话时仿佛带着水泡声：「……过期了十年，船票该验了。那位巡捕先生也是没买票就上了栈桥。」',
        },
        {
          key: 'zh-main-a3-07',
          senderKey: 'qiao',
          characterKey: 'shenyan',
          minutesAgo: 122,
          source:
            '「别让他把铃铛沉进水里！」沈砚扬声喊了一句，同时从大衣口袋里摸出那三张淡蓝色的永济轮渡船票举在胸前，「你要验票？票就在我们手里，民国八年的旧票，一分没少！」',
        },
        {
          key: 'zh-main-a3-08',
          senderKey: 'qiao',
          inGame: false,
          minutesAgo: 119,
          source: '（KP！我拿真船票分散他注意力，给陆哥或者书宁创造机会抢铃铛，能行吗？）',
        },
        {
          key: 'zh-main-a3-09',
          senderKey: 'yuzhou',
          inGame: false,
          minutesAgo: 117,
          source:
            '想法很棒！过一次幸运或者话术，过了的话船务员动作会停顿一轮，陆怀安下一枪算奖励骰。',
        },
        {
          key: 'zh-main-a3-10',
          senderKey: 'qiao',
          characterKey: 'shenyan',
          minutesAgo: 114,
          source: '.ra 幸运 拿三张旧船票吸引船务员注意',
          rollMatcher: (results) => results[0]?.type === 'CocRoll' && results[0].value <= 50,
        },
        {
          key: 'zh-main-a3-11',
          senderKey: 'yuzhou',
          speakerName: 'KP',
          inGame: true,
          minutesAgo: 110,
          source:
            '成功！黑衣船务员空洞的视线果然被沈砚手里那三张淡蓝色船票死死锁住，垂放铜铃的动作明显一滞。雾气翻涌的江心深处，隐约传来铁壳船身摩擦水面的低沉轰鸣。',
        },
        {
          key: 'zh-main-a3-12',
          senderKey: 'tang',
          characterKey: 'luhuaian',
          minutesAgo: 106,
          source: '.r cocb 手枪 瞄准船务员提着麻绳的那只手腕开枪打断绳索',
          rollMatcher: (results) => results[0]?.type === 'CocRoll' && results[0].value <= 32,
        },
        {
          key: 'zh-main-a3-13',
          senderKey: 'yuzhou',
          speakerName: 'KP',
          inGame: true,
          minutesAgo: 102,
          source:
            '漂亮的困难成功！枪声在雾夜江面炸响，子弹精准打断麻绳，白铜小铃「当啷」一声砸在湿滑的栈桥木板上，却在落地瞬间发出了一声诡异悠长的鸣响。黑衣船务员闷哼一声，猛地朝陆怀安扑来，枯瘦的手指带着一股腥冷江风划过他的肩侧！',
        },
        {
          key: 'zh-main-a3-14',
          senderKey: 'yuzhou',
          speakerName: 'KP',
          inGame: true,
          minutesAgo: 99,
          source:
            '陆怀安躲开要害但左臂被抓伤，扣 2 点生命；同时直面船务员帽檐下泡胀般的面孔与那声铃响，陆怀安、沈砚、周明澈各自过一次理智检定。',
        },
        {
          key: 'zh-main-a3-15',
          senderKey: 'tang',
          characterKey: 'luhuaian',
          minutesAgo: 96,
          source: '.st hp-2',
        },
        {
          key: 'zh-main-a3-16',
          senderKey: 'tang',
          characterKey: 'luhuaian',
          minutesAgo: 94,
          source: '.ra SAN 近距离直面黑衣船务员',
          rollMatcher: (results) => results[0]?.type === 'CocRoll' && results[0].value > 60,
        },
        {
          key: 'zh-main-a3-17',
          senderKey: 'qiao',
          characterKey: 'shenyan',
          minutesAgo: 92,
          source: '.ra SAN 栈桥上的铜铃鸣响',
          rollMatcher: (results) => results[0]?.type === 'CocRoll' && results[0].value > 58,
        },
        {
          key: 'zh-main-a3-18',
          senderKey: 'xunian',
          characterKey: 'zhoumingche',
          minutesAgo: 90,
          source: '.ra SAN 稳住心神盯着雾里的来船',
          rollMatcher: (results) => results[0]?.type === 'CocRoll' && results[0].value <= 64,
        },
        {
          key: 'zh-main-a3-19',
          senderKey: 'yuzhou',
          speakerName: 'KP',
          inGame: true,
          minutesAgo: 86,
          source:
            '周明澈顶住了冲击（仅微震扣 1 点理智）；陆怀安扣 3 点理智，沈砚扣 2 点理智。各自更新一下状态。',
        },
        {
          key: 'zh-main-a3-20',
          senderKey: 'tang',
          characterKey: 'luhuaian',
          minutesAgo: 84,
          source: '.st san-3',
        },
        {
          key: 'zh-main-a3-21',
          senderKey: 'qiao',
          characterKey: 'shenyan',
          minutesAgo: 82,
          source: '.st san-2',
        },
        {
          key: 'zh-main-a3-22',
          senderKey: 'xunian',
          characterKey: 'zhoumingche',
          minutesAgo: 80,
          source: '.st san-1',
        },
        {
          key: 'zh-main-a3-23',
          senderKey: 'mobei',
          characterKey: 'liangshuning',
          minutesAgo: 76,
          source:
            '「铃舌卡住就行！」梁书宁趁乱冲上前，一把脱下围巾裹住那只滚到木板边缘的白铜小铃，死死捂住铃口不让它再震出声，「别让它再响第三声！」',
        },
        {
          key: 'zh-main-a3-24',
          senderKey: 'xunian',
          characterKey: 'zhoumingche',
          minutesAgo: 72,
          source:
            '周明澈迅速把手里备用的医用乙醚瓶朝船务员脚下砸碎，拉住陆怀安的胳膊往栈桥岸边退：「陆探目，别恋战！江上的东西要靠岸了！」',
        },
        {
          key: 'zh-main-a3-25',
          senderKey: 'tang',
          characterKey: 'luhuaian',
          minutesAgo: 68,
          source:
            '陆怀安反手把长椅缝里那半枚黄铜巡捕徽章抠进掌心，咬牙又朝木桩补了一枪逼退黑衣人，掩护着梁书宁和沈砚往铁门方向退撤。',
        },
        {
          key: 'zh-main-a3-26',
          senderKey: 'yuzhou',
          speakerName: 'KP',
          inGame: true,
          minutesAgo: 62,
          source:
            '随着梁书宁用厚围巾死死按住铜铃，那股刺骨的江风仿佛骤然断了牵引。黑衣船务员停在候船亭边缘，没有追出铁栅栏，只是缓缓抬起湿淋淋的手，指向你们身后的雾海。',
        },
        {
          key: 'zh-main-a3-27',
          senderKey: 'yuzhou',
          speakerName: 'KP',
          inGame: true,
          minutesAgo: 56,
          source:
            '白茫茫的浓雾深处，一艘没有亮灯、船舷漆皮剥落的旧式双层铁壳渡轮正静悄悄地滑过三号码头外侧。船头模糊的宋体字在昏暗江面上依稀可辨——***「永济号」***。',
        },
        {
          key: 'zh-main-a3-28',
          senderKey: 'yuzhou',
          speakerName: 'KP',
          inGame: true,
          minutesAgo: 50,
          source:
            '甲板栏杆旁站着十来道一动不动的身影，似乎都在等待第三声铃响。几息之后，渡轮没有靠岸，而是顺着退潮的暗流重新隐没在浓雾深处。栈桥上只剩雨水敲打木板的沙沙声，候船亭里的绿色风灯也悄无声息地灭了。',
        },
        {
          key: 'zh-main-a3-29',
          senderKey: 'qiao',
          characterKey: 'shenyan',
          minutesAgo: 44,
          source:
            '沈砚背靠着冰凉的砖墙喘了好几口气，低头摸出怀表——指针正好停在五点四十五分。「……它没靠岸。可我们手里捂着的这只铃铛，还有陆探目捡到的徽章，说明这事绝没完。」',
        },
        {
          key: 'zh-main-a3-30',
          senderKey: 'qiao',
          characterKey: 'shenyan',
          minutesAgo: 40,
          source: '.st show',
        },
        {
          key: 'zh-main-a3-31',
          senderKey: 'tang',
          characterKey: 'luhuaian',
          minutesAgo: 35,
          source:
            '陆怀安把染泥的半枚巡捕徽章攥紧，看向还在微微发抖的梁书宁和周明澈：「先去周医生诊所把伤处理了。然后今晚我们得再去市政旧档案室把民国八年真正的沉船验尸报告翻出来——福伯还有一半实话没吐干净。」',
        },
        {
          key: 'zh-main-a3-32',
          senderKey: 'yuzhou',
          speakerName: 'KP',
          inGame: true,
          minutesAgo: 28,
          source:
            '远处的巡捕房岗亭隐约传来换班的哨声。雨水冲刷着三号码头湿滑的铁轨，第一幕至此告一段落——**下次开团衔接：夜访市政旧档案室与二访恒兴当铺。**',
        },
        {
          key: 'zh-main-a3-33',
          senderKey: 'qiao',
          inGame: false,
          minutesAgo: 24,
          source: '呼——刚才开枪断绳和围巾捂铃那一段节奏太爽了！大家辛苦啦！',
        },
        {
          key: 'zh-main-a3-34',
          senderKey: 'mobei',
          inGame: false,
          minutesAgo: 21,
          source: '虽然我理智掉了 2 点，但能亲手把铜铃摁住值了！下回一定先把那张照片的来路查清楚。',
        },
        {
          key: 'zh-main-a3-35',
          senderKey: 'xunian',
          inGame: false,
          minutesAgo: 18,
          source: '大家记得把今天新挖出来的线索补到「线索板」里，我顺便记一下陆探目左臂的伤。',
        },
        {
          key: 'zh-main-a3-36',
          senderKey: 'yuzhou',
          inGame: false,
          minutesAgo: 16,
          source:
            '辛苦各位！今天推进超顺利，我已经把下一段的档案室私密频道也开了，沈砚和周医生可以先在那边对一下夜访细节。',
        },
      ],
      deletedMessages: [
        {
          key: 'zh-main-del-01',
          senderKey: 'mobei',
          deletedByKey: 'mobei',
          characterKey: 'liangshuning',
          inGame: false,
          source: '刚刚发重了一条，我删掉重发。',
          minutesAgo: 311,
          deletedMinutesAgo: 310,
        },
      ],
    },
    {
      key: 'archive-room',
      name: '旧档案室',
      topic: '私密分团频道：沈砚与周明澈夜访市政旧档案室',
      isPublic: false,
      defaultDiceType: 'd100',
      type: 'in_game',
      createdDaysAgo: 12,
      members: [
        { userKey: 'yuzhou', isMaster: true, joinedDaysAgo: 12 },
        { userKey: 'qiao', characterKey: 'shenyan', joinedDaysAgo: 12 },
        { userKey: 'xunian', characterKey: 'zhoumingche', joinedDaysAgo: 12 },
      ],
      messages: [
        {
          key: 'zh-arc-01',
          senderKey: 'yuzhou',
          speakerName: 'KP',
          inGame: true,
          minutesAgo: 55,
          source:
            '市政旧档案室位于钟楼地下一层。看门人收了半包香烟便躲回值班室打盹，留给你们一盏昏黄的马灯和三排积满灰尘的民国初年航运卷宗。',
        },
        {
          key: 'zh-arc-02',
          senderKey: 'qiao',
          characterKey: 'shenyan',
          minutesAgo: 52,
          source:
            '「陆探目和书宁还在诊所那边看守那只铜铃，咱们动作快点，半小时内翻完就撤。」沈砚拎起马灯顺着标签往民国八年的铁柜走去。',
        },
        {
          key: 'zh-arc-03',
          senderKey: 'qiao',
          characterKey: 'shenyan',
          minutesAgo: 50,
          source: '.ra 图书馆使用 检索民国八年十月的「永济号」航运记录',
          rollMatcher: (results) => results[0]?.type === 'CocRoll' && results[0].value <= 65,
        },
        {
          key: 'zh-arc-04',
          senderKey: 'yuzhou',
          speakerName: 'KP',
          inGame: true,
          minutesAgo: 46,
          source:
            '你在最下层的铁皮盒里翻出了一份未归档的*海事验尸抄件*：当年「永济号」打捞上来的七具遗体中，有三人衣袋里都装着同款白铜小铃。',
        },
        {
          key: 'zh-arc-05',
          senderKey: 'xunian',
          characterKey: 'zhoumingche',
          minutesAgo: 43,
          source: '「让我看看验尸单。」周明澈接过发脆的油印纸，凑到马灯玻璃罩前逐行细看。',
        },
        {
          key: 'zh-arc-06',
          senderKey: 'xunian',
          characterKey: 'zhoumingche',
          minutesAgo: 40,
          source: '.ra 医学 核对验尸抄件上的死因描述',
          rollMatcher: (results) => results[0]?.type === 'CocRoll' && results[0].value <= 65,
        },
        {
          key: 'zh-arc-07',
          senderKey: 'yuzhou',
          speakerName: 'KP',
          inGame: true,
          minutesAgo: 36,
          source:
            '周明澈一眼看出破绽：抄件写的是「溺水身亡」，可肺部解剖记录却注明*并无江水吸入*，反而记录了极低的体温与耳膜破裂——签字验尸官的名字被人用墨笔划掉了，但能看出是个「陈」字偏旁。',
        },
        {
          key: 'zh-arc-08',
          senderKey: 'qiao',
          characterKey: 'shenyan',
          minutesAgo: 32,
          source:
            '「连当年的验尸官都姓陈？抄下来，我明天顺着巡捕房人事录把这层关系也查个底朝天。」沈砚飞快在速记本上记下卷宗编号。',
        },
      ],
    },
    {
      key: 'ooc',
      name: '茶水间',
      topic: '场外闲聊、约团时间与规则讨论',
      isPublic: true,
      defaultDiceType: 'd100',
      type: 'out_of_game',
      createdDaysAgo: 45,
      members: [
        { userKey: 'yuzhou', isMaster: true, joinedDaysAgo: 45 },
        { userKey: 'qiao', joinedDaysAgo: 44 },
        { userKey: 'xunian', joinedDaysAgo: 44 },
        { userKey: 'mobei', joinedDaysAgo: 43 },
        { userKey: 'tang', joinedDaysAgo: 42 },
        { userKey: 'chenmo', joinedDaysAgo: 18 },
      ],
      messages: [
        {
          key: 'zh-ooc-01',
          senderKey: 'yuzhou',
          inGame: false,
          minutesAgo: 460,
          source: '这周六晚上八点半继续跑，预计推进到三号码头夜探，大家时间都没问题吧？',
        },
        {
          key: 'zh-ooc-02',
          senderKey: 'qiao',
          inGame: false,
          minutesAgo: 452,
          source:
            '可以！顺便把沈砚的属性指令整理了一下，以后直接用 `.ra 侦查` 和 `.st hp-1` 就行，省得每次翻表。',
        },
        {
          key: 'zh-ooc-03',
          senderKey: 'xunian',
          inGame: false,
          minutesAgo: 445,
          source:
            '周六 OK。需要复习 7e 奖励骰/惩罚骰记法的可以直接看这里：[CoC 7e 速查](https://example.com/coc7e-ref)\n```\n.ra 侦查       -- 普通技能检定\n.r cocb 心理学 -- 一个奖励骰\n.r cocp 潜行   -- 一个惩罚骰\n```',
        },
        {
          key: 'zh-ooc-04',
          senderKey: 'mobei',
          inGame: false,
          minutesAgo: 438,
          source: '我周六八点四十左右到，可以先从茶馆吃蟹壳黄接上，顺便点壶茉莉花茶（。',
        },
        {
          key: 'zh-ooc-05',
          senderKey: 'tang',
          inGame: false,
          minutesAgo: 430,
          source:
            '没问题，我准时在。陆怀安角色卡设成 Secret 了，大家平时看不到我私下备忘，别以为我没写卡哈哈。',
        },
        {
          key: 'zh-ooc-06',
          senderKey: 'yuzhou',
          inGame: false,
          minutesAgo: 20,
          source:
            '今天跑完感觉节奏刚刚好！下一幕大概就是最终幕了，下周六同一时间见，记得给自己的 SAN 祈祷一下。',
        },
      ],
    },
    {
      key: 'clue-doc',
      name: '线索板',
      topic: '协作线索汇总（文档频道，成员可直接补充编辑）',
      isPublic: false,
      defaultDiceType: 'd100',
      isDocument: true,
      type: 'document',
      createdDaysAgo: 44,
      members: [
        { userKey: 'yuzhou', isMaster: true, joinedDaysAgo: 44 },
        { userKey: 'qiao', joinedDaysAgo: 44 },
        { userKey: 'xunian', joinedDaysAgo: 44 },
        { userKey: 'mobei', joinedDaysAgo: 43 },
        { userKey: 'tang', joinedDaysAgo: 42 },
      ],
      messages: [
        {
          key: 'zh-doc-01',
          senderKey: 'qiao',
          inGame: false,
          minutesAgo: 500,
          source:
            '**已知关键人物**\n- **福伯（吴顺福）**：恒兴当铺老账房，实为民国八年「永济号」唯一生还账房。\n- **黑衣船务员**：在三号码头试图将白铜小铃沉入江中唤船。\n- **陈志明**：陆怀安失踪的老同事，巡捕徽章遗落在三号码头候船亭。',
        },
        {
          key: 'zh-doc-02',
          senderKey: 'mobei',
          inGame: false,
          minutesAgo: 460,
          source:
            '**物证与时间线**\n- 民国八年十月十七日：「永济号」大雾响铃三声后失联，吴顺福携木箱生还。\n- 民国十七年十月十七日：十年期满，恒兴当铺后院失火，底簿被撕去一页。\n- 民国十七年十月十八日傍晚：白铜小铃被书宁用围巾裹住，永济号未靠岸便退回雾中。',
        },
        {
          key: 'zh-doc-03',
          senderKey: 'xunian',
          inGame: false,
          minutesAgo: 30,
          source:
            '**验尸记录疑点**\n- 三名遇难者并非溺毙，存在*耳膜破裂*与异常低温，且随身携带白铜小铃。',
        },
      ],
    },
    {
      key: 'prelude',
      name: '第零幕-车卡',
      topic: '已归档：开团前车卡属性掷骰与人物引入',
      isPublic: true,
      defaultDiceType: 'd100',
      type: 'in_game',
      isArchived: true,
      createdDaysAgo: 45,
      members: [
        { userKey: 'yuzhou', isMaster: true, joinedDaysAgo: 45 },
        { userKey: 'qiao', characterKey: 'shenyan', joinedDaysAgo: 44 },
        { userKey: 'mobei', characterKey: 'liangshuning', joinedDaysAgo: 43 },
      ],
      messages: [
        {
          key: 'zh-pre-01',
          senderKey: 'yuzhou',
          speakerName: 'KP',
          inGame: false,
          minutesAgo: 60000,
          source: '本频道用于开团前掷属性与对人物关系，正式开团后归档留存。',
        },
        {
          key: 'zh-pre-02',
          senderKey: 'qiao',
          inGame: false,
          minutesAgo: 59900,
          source: '.r 3#(3d6*5) 沈砚车卡备选三组属性',
        },
        {
          key: 'zh-pre-03',
          senderKey: 'mobei',
          inGame: false,
          minutesAgo: 59800,
          source: '顾长青在第零幕结束后先回乡休养了，正篇我换成徒弟梁书宁接手调查。',
        },
      ],
    },
  ],
};
