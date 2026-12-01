import { Scene } from './component/scene'

function App() {
  return (
     <>
      {/* Fixed full-screen canvas behind everything */}
      <Scene />

      {/* Tall scrollable content to drive the animation */}
      <main style={{ position: "relative", height: "300vh", zIndex: 1 }}>
        <section style={{ height: "100vh" }}>
          <h1 style={{ color: "#fff", textAlign: "center", paddingTop: "40vh" }}>

          </h1>
        </section>
      </main>
    </>
  )
}

export default App
