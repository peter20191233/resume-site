import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react'
import { startGame, stopGame } from '@/game/boot'

function emitControl(control: string, down: boolean) {
  window.dispatchEvent(new CustomEvent('game-control', { detail: { control, down } }))
}
function controlProps(control: string) {
  return {
    onPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => { e.preventDefault(); e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); emitControl(control, true) },
    onPointerUp: (e: ReactPointerEvent<HTMLButtonElement>) => { e.preventDefault(); e.stopPropagation(); emitControl(control, false) },
    onPointerCancel: () => emitControl(control, false),
    onContextMenu: (e: ReactPointerEvent<HTMLButtonElement>) => e.preventDefault(),
  }
}

export default function Home() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    startGame(canvas)
    return () => stopGame()
  }, [])

  return (
    <div id="game-root" data-state="title">
      <canvas id="game-canvas" ref={canvasRef} aria-label="Трёхмерный игровой город Neon District" />
      <div className="vignette" />
      <div id="damage-flash" />

      <section id="title-screen" className="screen" aria-label="Главное меню">
        <div className="title-content">
          <div className="brand-tag">ORIGINAL 3D CRIME SANDBOX</div>
          <h1>NEON<br /><span>DISTRICT</span></h1>
          <p className="title-lead">Город не спит. Ты — тоже.</p>
          <p className="title-copy">Угоняй машины, выполняй три контракта и уходи от погони. Здесь каждый прохожий и каждая патрульная сирена — часть твоей истории.</p>
          <div className="title-actions">
            <button id="start-button" className="primary" disabled>НАЧАТЬ КОНТРАКТ <kbd>SPACE</kbd></button>
            <button id="title-appearance">ОБЛИК: <strong id="title-appearance-name">КУРЬЕР</strong></button>
          </div>
          <div className="title-controls">
            <div><kbd>WASD</kbd><span>Движение / вождение</span></div>
            <div><kbd>МЫШЬ</kbd><span>Камера / прицел</span></div>
            <div><kbd>ЛКМ / F</kbd><span>Огонь пешком и из авто</span></div>
            <div><kbd>E</kbd><span>Угнать / покинуть машину</span></div>
            <div><kbd>1—3 / Q</kbd><span>Сменить оружие</span></div>
            <div><kbd>C</kbd><span>Сменить внешность</span></div>
          </div>
          <div className="touch-help">Левая зона экрана — движение, правая — камера. Используйте кнопки «Огонь», «E · Авто», «Оружие» и «Тормоз».</div>
        </div>
        <div className="title-foot"><span>SECTOR 07</span><span>23:48 / LIGHT RAIN</span></div>
      </section>

      <div id="hud">
        <section className="objective-panel">
          <div className="hud-label" id="contract-label">КОНТРАКТ 01 / 03</div>
          <h2 id="objective-title">Нужны колёса</h2>
          <p id="objective-detail">Угоните отмеченный автомобиль</p>
        </section>
        <section className="map-panel">
          <div id="wanted" aria-label="Уровень розыска">☆☆☆☆☆</div>
          <canvas id="minimap" width="180" height="180" aria-label="Миникарта" />
          <div className="money" id="money">$ 0000</div>
        </section>
        <section className="vitals-panel">
          <div className="vital-row"><span>ЗДОРОВЬЕ</span><b id="health-value">100</b></div>
          <div className="bar"><i id="health-bar" /></div>
          <div className="vital-row vehicle-only"><span>МАШИНА</span><b id="vehicle-value">100</b></div>
          <div className="bar vehicle-only"><i id="vehicle-bar" /></div>
          <div className="speedometer vehicle-only"><b id="speed-value">0</b><span>КМ/Ч</span></div>
        </section>
        <section className="weapon-panel">
          <div className="weapon-name" id="weapon-name">ПИСТОЛЕТ P9</div>
          <div className="ammo"><b id="ammo-mag">12</b><span>/</span><span id="ammo-reserve">72</span></div>
          <div className="weapon-slots"><span id="slot-0" className="active">1 P9</span><span id="slot-1">2 SMG</span><span id="slot-2">3 R12</span></div>
          <div className="appearance-name" id="appearance-name">C · КУРЬЕР</div>
        </section>
        <div id="crosshair"><i /><i /><i /><i /><b /></div>
        <div id="interaction-prompt" />
        <div id="notification" />
        <div id="reload-indicator">ПЕРЕЗАРЯДКА</div>
      </div>

      <div className="top-actions">
        <button id="sound-button" aria-label="Выключить звук">ЗВУК ВКЛ</button>
        <button id="pause-button" aria-label="Пауза">ПАУЗА</button>
      </div>

      <section id="pause-screen" className="screen modal-screen" aria-label="Пауза">
        <div className="modal-card">
          <div className="brand-tag">SECTOR 07 / PAUSED</div>
          <h2>ПАУЗА</h2>
          <p>Город подождёт. Погоня — тоже.</p>
          <button id="resume-button" className="primary">ПРОДОЛЖИТЬ <kbd>ESC</kbd></button>
          <button id="pause-appearance">СМЕНИТЬ ОБЛИК</button>
          <button id="restart-button">НАЧАТЬ ЗАНОВО</button>
          <button id="menu-button">В ГЛАВНОЕ МЕНЮ</button>
        </div>
      </section>

      <section id="end-screen" className="screen modal-screen" aria-label="Результат игры">
        <div className="modal-card end-card">
          <div className="brand-tag" id="end-tag">RUN COMPLETE</div>
          <h2 id="end-title">ГОРОД ТВОЙ</h2>
          <p id="end-copy">Все контракты закрыты.</p>
          <div className="end-stats">
            <div><span>КОНТРАКТЫ</span><b id="end-contracts">3 / 3</b></div>
            <div><span>НАГРАДА</span><b id="end-money">$ 0</b></div>
            <div><span>ТОЧНОСТЬ</span><b id="end-accuracy">0%</b></div>
          </div>
          <button id="end-restart" className="primary">ЕЩЁ ОДИН ЗАЕЗД</button>
          <button id="end-menu">В ГЛАВНОЕ МЕНЮ</button>
        </div>
      </section>

      <div className="touch-controls" aria-label="Сенсорное управление">
        <div className="touch-stick"><span>ДВИЖЕНИЕ</span><i /></div>
        <div className="touch-buttons">
          <button className="touch-small" {...controlProps('weapon')}>ОРУЖИЕ</button>
          <button className="touch-small" {...controlProps('interact')}>E · АВТО</button>
          <button className="touch-small" {...controlProps('brake')}>ТОРМОЗ</button>
          <button className="touch-fire" {...controlProps('fire')}>ОГОНЬ</button>
        </div>
      </div>
    </div>
  )
}
