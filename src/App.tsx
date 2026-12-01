import {BackgroundCubesGrid} from './component/bg-cube'
import './App.css'

function App() {
  return (
    <div>
    <div className='relative min-h-screen w-full'>
      <BackgroundCubesGrid variant='isometric' damping={0.08}/>
      <div className='relative z-10 flex h-screen item-center justify-center pointer-events-none'>
        <h1 className='text-4x1 font-bold text-black'>WAVE</h1>
      </div>

    </div>
    {/* <div className='relative min-h-screen w-full bg-[#0b0b0d]'>
      <BackgroundCubesGrid variant='perspective' waveColor='#ff6a2b' glow={1.5} />
      <div className='relative z-10 flex h-screen items-center justify-center pointer-events-none'>
        <h1>WAVES</h1>
      </div>
    </div> */}
    </div>

  )
}

export default App
