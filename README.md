# BITBACK Radar

실시간 코인 타점 신호 대시보드. OKX 무기한 선물 공개 시세(키·가입 없음)로 34종을 60초마다 훑어
VANTA 눌림목 6조건을 계산하고, 진입가 · 손절가 · 1·2차 익절가를 제시한다.

- 라이브: https://0velo.github.io/Rader/
- 데이터: OKX 공개 API → 실패 시 Bitget → Gate.io 자동 폴백 (전부 브라우저 CORS 허용)
- 빌드 없음: 정적 HTML/CSS/JS (GitHub Pages `main` / root 배포)

## 신호 로직 (VANTA · 단타 상승장 눌림 롱)

`work/Trade-auto`(Rust) / `repos_bitback/src/beginner.py` 이식을 그대로 옮겼다.

| 조건 | 기준 |
| --- | --- |
| 15분 RSI(14) | 25 미만으로 눌림 |
| 15분 추세 | 종가 > 15분 EMA200 |
| 4시간 추세 | 코인 4h EMA200 대비 +5% 이상 |
| 비트 추세 | BTC 4h EMA200 위 |
| 하루 변동성 | 최근 7일 로그수익률 표준편차 × √96 ≥ 4.75% |
| 24시간 등락 | -8% 이상 |

- 진입: 6/6이면 현재가, 아니면 `min(현재가, 직전 확정봉 종가) - 0.25 ATR` 지정가 대기
- 손절: 지지선(최근 8봉 저점 - 0.2 ATR)과 증거금 -6%(가격 -0.6%) 중 가까운 쪽, 최소 0.5 ATR / 최대 3%
- 익절: 1차 +1.0%, 2차 +1.5% (VANTA 10배 기준 증거금 +10% / +15%)
- 레버리지: ATR% 로 2~5배, 시드의 25%만 투입 (초보자 상한)
- 신뢰도: 충족 조건 70% + 진입까지 남은 거리 30%
- 상태: `진입 임박`(5/6 이상 & 거리 ≤1.1) · `눌림 대기`(4/6 이상 & 거리 ≤2.6) · `관망`

## 구조

```
index.html
assets/css/app.css
assets/js/api.js         시세 어댑터 (OKX / Bitget / Gate)
assets/js/indicators.js  EMA·RSI·ATR·변동성·등락 (indicators.rs 이식)
assets/js/vanta.js      6조건 판정 + 진입/손절/익절 계산
assets/js/chart.js      캔버스 캔들 차트 (레벨 라인·크로스헤어)
assets/js/app.js        스캔 루프·렌더링
```

## 갱신

- 60초 자동 갱신 (탭이 백그라운드면 멈췄다가 복귀 시 재개)
- 15분봉은 300봉만 받아 900봉 롤링 버퍼에 병합, 4시간봉은 5분 캐시

참고용 신호이며 투자 판단의 근거로만 쓴다.
