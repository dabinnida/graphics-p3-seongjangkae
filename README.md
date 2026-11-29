# My Little Growth (나와 함께 성장하는 생명체)

부산대학교 컴퓨터그래픽스 P3 개인 프로젝트. **three.js(WebGL) 트랙**으로 만들었습니다.

현실에서 해낸 작은 일(방 청소 10분, 샤워하기, 과제 하나)을 기록하면, 3D 세계의 생명체가 다리가 자라 점프를 배우고 전에는 못 가던 언덕에 올라갑니다. 탐험하며 주운 취향 먹이를 골라 먹이면 생명체의 모습이 바뀝니다.

> 문제 정의: 일상을 잘 관리하고 싶은 사용자는 작은 일상 목표를 달성하더라도, 숫자와 체크리스트 중심의 기록 방식에서는 성취감과 성장의 변화를 충분히 체감하기 어렵다.

## 실행

브라우저는 `file://`로 연 페이지에서 모델을 읽지 못하므로 로컬 서버가 필요합니다. three.js는 CDN에서 받으므로 인터넷 연결이 필요합니다.

```bash
# 이 README가 있는 폴더에서
python -m http.server 8000
```

브라우저에서 http://localhost:8000/web/ 을 엽니다.

| 주소 옵션 | 동작 |
|---|---|
| `?reset` | 저장된 진행을 지우고 처음부터 (시연용) |
| `?debug` | 왼쪽 아래에 "성취 +1" 테스트 버튼 |
| `?pivot=center` | Squash & Stretch를 몸 중심 기준으로 (비교용: 발이 땅에 묻힘) |

## 조작

| 입력 | 동작 |
|---|---|
| W A S D | 이동 (카메라 기준) |
| Shift | 달리기 |
| Space | 점프 (Lv2부터), 공중에서 한 번 더 누르면 이단 점프 (Lv3부터) |
| 마우스 드래그 / 휠 | 카메라 회전 / 확대 |
| 클릭 | 그곳으로 걷기, 미니맵 클릭 이동 |
| 오른쪽 패널 | 오늘의 작은 목표 추가, "했어요"로 완료 |
| 아래 보관함 | 주운 먹이를 골라 무엇이 바뀌는지 보고 "먹이기" |
| F / B / M | 공 던지기 / 충돌 영역 보기 / 소리 |

## 핵심 흐름

1. 이름을 지어 줍니다. 처음에는 다리가 없어 걷기만 할 수 있습니다.
2. 1.0 m 언덕 위에 수정이 보이지만 올라갈 수 없습니다(걸어서 오를 수 있는 높이는 0.3 m).
3. 오늘의 목표를 하나 해내면 성취 +1 → Lv2, 다리가 자라고 점프를 배웁니다.
4. 점프(최고 1.3 m)로 언덕에 올라 수정을 줍습니다. 보관함에 들어갈 뿐 바로 먹지는 않습니다.
5. 보관함에서 수정을 골라 먹이면 수정이 곡선을 그리며 입으로 날아가고, 머리에 수정 뿔이 돋습니다.
6. 성취 3개면 Lv3, 작은 날개가 생기고 이단 점프(약 2.6 m)로 2.2 m 탑 위의 별에 닿습니다.

목표를 하지 않은 날에도 이미 얻은 능력은 그대로이고, 퇴화나 벌점은 없습니다.

## Starter Pack이 한 것과 내가 한 것

첫 커밋이 Starter Pack 원본 그대로이고, 이후 커밋이 모두 이 프로젝트의 작업입니다(`git log --stat`).

| 구분 | Starter Pack (그대로 사용) | 이 프로젝트에서 새로 만들거나 바꾼 것 |
|---|---|---|
| 캐릭터 | GLB 사람 캐릭터, skinning 애니메이션 | 기본 도형으로 조립한 생명체, 계층 구조, 절차적 애니메이션(`growth/creature.js`, `parts.js`) |
| 이동 | WASD, 클릭 이동, 2D 충돌(`pushOut`) | 그대로 사용 |
| 수직 운동 | 없음 (공에만 중력) | 중력, 점프, 이단 점프, 높이 있는 착지 판정(`growth/motion.js`) |
| 충돌 | 바닥에 투영한 AABB와 원 | 같은 충돌체에 높이를 더해 "밟을 수 있는 면 / 벽"으로 구분 |
| 애니메이션 | AnimationMixer 클립 재생 | 발 기준 Squash & Stretch(`growth/squash.js`), 베지에 먹이 궤적(`growth/bezier.js`) |
| 장면 | 마을 `scene.json` | 시작 위치와 카메라 방향만 수정, 공원 서쪽에 놀이터 추가(`growth/playground.json`) |
| 게임 시스템 | 강아지 상태 기계, observer 이벤트 | 목표, 성장 단계, 능력 해금, 먹이 수집, 보관함, 외형 슬롯, 저장(`growth/store.js`, `game.js`, `foods.js`) |
| UI | 영어 도움말 HUD, 미니맵 | 성장 카드, 목표 패널, 보관함, 토스트(`growth/ui.js`, `growth.css`). 도움말은 한국어로 |
| 소리 | 효과음 시스템과 라이브러리 | `sounds.json`에 점프, 착지, 수집, 먹기, 성장 역할 추가(파일은 팩 라이브러리) |

`web/main.js`의 변경은 생명체 생성, 놀이터 로드, Space 키, 입력창 타이핑 무시, 카메라 높이 정도입니다.

## 직접 구현한 그래픽스 기법

| 기법 | 수업 | 파일 | 요약 |
|---|---|---|---|
| 피벗 기준 비균일 스케일 | 행렬과 변환 | `growth/squash.js` | M = T(c)·S(sx, sy, sz)·T(−c), c = 발. 부피 보존 sx = sz = 1/√sy, 감쇠 스프링으로 출렁임 |
| 계층 변환 | 행렬과 변환 | `growth/creature.js` | root → squash → body → sockets. 귀, 뿔, 날개가 몸의 이동, 회전, 찌그러짐을 그대로 따라감 |
| 중력과 높이 있는 착지 판정 | 충돌 감지 | `growth/motion.js` | 반암시적 오일러, v0 = √(2gh). 팩의 2D 충돌체에 높이를 더해 바닥/벽 구분, 이전 프레임 발 높이로 관통 방지 |
| 구-구 수집 판정 | 충돌 감지 | `growth/foods.js` | \|p − f\|² < (r_p + r_f)², 3D라서 높은 곳 먹이는 점프해야 닿음 |
| 베지에 곡선 | 곡선 | `growth/bezier.js` | de Casteljau로 2차 베지에. 끝점(입)을 매 프레임 다시 읽어 움직이는 목표를 따라감 |
| 선형 보간 | 곡선 | `creature.js` | 다리, 날개 성장, 피부 발광 색, easeOutBack으로 새 부위가 튀어나옴 |

three.js가 처리하는 것: 메시 삼각형 생성, 행렬 곱과 GPU 전송, 투영, 조명과 PBR 셰이딩, 그림자 맵.

## 파일 구조

```
web/
  index.html, main.js           Starter Pack (연결 부분만 수정)
  actors.js, physics.js, minimap.js, sound.js   Starter Pack 그대로
  growth/                       이 프로젝트에서 새로 작성
    creature.js   생명체: 계층 구조, 상태 기계, 점프, 먹기, 외형
    parts.js      몸, 얼굴, 다리, 날개, 외형 부위 (기본 도형)
    motion.js     중력, 점프, 착지 판정
    squash.js     Squash & Stretch
    bezier.js     de Casteljau
    playground.json / playground.js   발판 데이터와 생성
    foods.js      먹이 모델과 수집
    store.js      상태, 레벨, 먹이 표, 저장
    ui.js, growth.css   패널
    game.js       위 모듈 연결
    effects.js    반짝이 효과
```

## 에셋 출처와 라이선스

새로 추가한 외부 에셋은 없습니다. 생명체, 발판, 먹이는 모두 코드로 만든 기본 도형입니다. 모델, HDRI, 효과음은 Starter Pack에 들어 있던 것으로, 출처와 라이선스는 [`ASSETS.md`](ASSETS.md)에 있습니다(Kenney 등 CC0). 추가로 사용한 효과음 파일:

- `kenney-digital-audio/phaseJump1.ogg`, `phaseJump3.ogg` (점프)
- `kenney-interface-sounds/drop_002.ogg`, `error_004.ogg`, `confirmation_002.ogg`, `pluck_001.ogg`, `pluck_002.ogg`, `maximize_006.ogg`
- `kenney-music-jingles/pizzicato/jingles_PIZZI00.ogg` (성장)

## AI 사용

기획 정리와 코드 작성에 Claude(Anthropic)를 사용했습니다. 커밋 메시지의 `Co-Authored-By` 줄로 표시되어 있습니다. 상세 내역은 보고서에 적습니다.

기획서(문제 정의, 페르소나, MoSCoW, 성공 기준, 설계, 개발 계획)는 [`docs/PLAN.md`](docs/PLAN.md)에 있습니다.

Starter Pack의 원래 README는 [`docs/STARTER_PACK_README.md`](docs/STARTER_PACK_README.md)에 있습니다.
