import { useState, useRef, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import UploadZone from '../components/UploadZone'

/*
  Add this to index.html <head> for the fonts (or swap for any pair you like):
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,500;9..144,600&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
*/

const SERIF = "font-['Fraunces',Georgia,serif]"
const SANS = "font-['Inter',system-ui,sans-serif]"

const FIELDS = [
  { name: 'N', label: 'Nitrogen', unit: 'kg/ha' },
  { name: 'P', label: 'Phosphorus', unit: 'kg/ha' },
  { name: 'K', label: 'Potassium', unit: 'kg/ha' },
  { name: 'ph', label: 'Soil pH', unit: '0–14' },
  { name: 'temperature', label: 'Temperature', unit: '°C' },
  { name: 'humidity', label: 'Humidity', unit: '%' },
  { name: 'rainfall', label: 'Rainfall', unit: 'mm' },
]

const SectionLabel = ({ no, children }) => (
  <div className="mb-5 flex items-baseline gap-3 border-b border-[#d8cfbd] pb-3">
    <span className={`${SERIF} text-sm italic text-[#a1552f]`}>{no}</span>
    <h2 className={`${SERIF} text-xl font-medium text-[#2b2a26]`}>{children}</h2>
  </div>
)

const Ranking = ({ results }) => (
  <ol className="divide-y divide-[#d8cfbd] border-y border-[#d8cfbd]">
    {results.map((r, i) => {
      const pct = Math.max(0, Math.min(100, Number(r.probability) || 0))
      return (
        <li key={i} className="grid grid-cols-[2rem_1fr_auto] items-center gap-x-3 gap-y-2 py-3">
          <span className={`${SERIF} text-lg italic text-[#a1552f]`}>{i + 1}</span>
          <span className={`${SERIF} text-lg capitalize text-[#2b2a26]`}>{r.crop}</span>
          <span className="text-sm tabular-nums text-[#5b584f]">{r.probability}%</span>
          <span className="col-start-2 col-end-4 h-[3px] bg-[#e6dfd0]">
            <span className="block h-full bg-[#4a5d3a]" style={{ width: `${pct}%` }} />
          </span>
        </li>
      )
    })}
  </ol>
)

const Home = () => {
  const [uploadResults, setUploadResults] = useState([])
  const [topResults, setTopResults] = useState([])
  const [extracted, setExtracted] = useState({})
  const [sources, setSources] = useState({})
  const [usedDefaults, setUsedDefaults] = useState([])
  const [rawText, setRawText] = useState('')
  const [uploadError, setUploadError] = useState('')
  const [predictLoading, setPredictLoading] = useState(false)
  const [uploadLoading, setUploadLoading] = useState(false)
  const [formData, setFormData] = useState({
    N: '',
    P: '',
    K: '',
    temperature: '',
    humidity: '',
    ph: '',
    rainfall: ''
  })
  const [chatMessages, setChatMessages] = useState([])
  const [chatInput, setChatInput] = useState('')
  const [chatOpen, setChatOpen] = useState(false)
  const messagesEndRef = useRef(null)
  const navigate = useNavigate()
  const [userLoading, setUserLoading] = useState(true)
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [user, setUser] = useState(null)

  useEffect(() => {
    checkAuth()
  }, [])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [chatMessages])

  const checkAuth = async () => {
    try {
      const response = await fetch('/api/user', { credentials: 'include' })
      if (response.ok) {
        const data = await response.json()
        setUser(data.user)
        setIsAuthenticated(true)
      } else {
        navigate('/login')
      }
    } catch (error) {
      navigate('/login')
    }
    setUserLoading(false)
  }

  const handlePredict = async (e) => {
    e.preventDefault()
    setPredictLoading(true)
    setTopResults([])

    try {
      const data = new FormData(e.target)
      const response = await fetch('/api/predict', {
        method: 'POST',
        body: data,
        credentials: 'include'
      })
      const result = await response.json()
      if (result.success) {
        setTopResults(result.top_results)
      }
    } catch (error) {
      console.error('Predict error:', error)
    }
    setPredictLoading(false)
  }

  const handleUpload = async (formData) => {
    setUploadLoading(true)
    setUploadError('')
    setUploadResults([])

    try {
      const response = await fetch('/api/upload', {
        method: 'POST',
        body: formData,
        credentials: 'include'
      })
      const result = await response.json()
      if (result.success) {
        setUploadResults(result.upload_results)
        setExtracted(result.extracted || {})
        setSources(result.sources || {})
        setUsedDefaults(result.used_defaults || [])
        setRawText(result.raw_text || '')
      } else {
        setUploadError(result.error)
      }
    } catch (error) {
      setUploadError('Upload failed')
    }
    setUploadLoading(false)
  }

  const handleChatSend = async () => {
    if (!chatInput.trim()) return

    const userMsg = chatInput.trim()
    setChatMessages(prev => [...prev, { sender: 'You', text: userMsg }])
    setChatInput('')

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ message: userMsg })
      })
      const data = await response.json()
      setChatMessages(prev => [...prev, { sender: 'Dhara', text: data.reply }])
    } catch (error) {
      setChatMessages(prev => [...prev, { sender: 'Dhara', text: 'Sorry, chat unavailable.' }])
    }
  }

  const handleLogout = async () => {
    try {
      await fetch('/api/logout', { method: 'POST', credentials: 'include' })
    } catch (error) {}
    navigate('/login')
  }

  if (userLoading) {
    return (
      <div className={`${SERIF} flex min-h-screen items-center justify-center bg-[#f4efe6] italic text-[#5b584f]`}>
        Loading…
      </div>
    )
  }

  return (
    <div className={`${SANS} min-h-screen bg-[#f4efe6] text-[#2b2a26] antialiased`}>
      <div className="mx-auto max-w-3xl px-5 pb-32 pt-6 sm:px-8">
        {/* Top bar */}
        <header className="flex items-center justify-between border-b border-[#2b2a26] pb-4">
          <span className={`${SERIF} text-lg font-semibold tracking-tight`}>Dhara</span>
          <button
            onClick={handleLogout}
            className="text-sm text-[#5b584f] underline decoration-[#d8cfbd] underline-offset-4 transition hover:text-[#a1552f] hover:decoration-[#a1552f]"
          >
            Log out
          </button>
        </header>

        {/* Intro */}
        <div className="py-14 sm:py-20">
          <p className="mb-4 text-xs font-medium uppercase tracking-[0.18em] text-[#4a5d3a]">
            {user ? `Welcome back, ${user.name}` : 'Crop recommendation'}
          </p>
          <h1 className={`${SERIF} max-w-xl text-4xl font-medium leading-[1.08] tracking-tight sm:text-6xl`}>
            Find out what your soil wants to grow.
          </h1>
          <p className="mt-5 max-w-md text-[15px] leading-relaxed text-[#5b584f]">
            Upload a soil test report or enter your readings by hand, and we'll rank the crops best suited to your land.
          </p>
        </div>

        {uploadError && (
          <div className="mb-10 border-l-2 border-[#a1552f] bg-[#ecdfcf] px-4 py-3 text-sm text-[#7a3a1c]">
            {uploadError}
          </div>
        )}

        {/* 01 Upload */}
        <section className="mb-16">
          <SectionLabel no="01">Upload a soil test report</SectionLabel>
          <UploadZone onUpload={handleUpload} />
          <button
            disabled={uploadLoading}
            className="mt-4 w-full rounded-sm bg-[#2b2a26] px-5 py-3.5 text-sm font-medium text-[#f4efe6] transition hover:bg-[#4a5d3a] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {uploadLoading ? 'Reading your report…' : 'Extract and predict'}
          </button>

          {uploadResults.length > 0 && (
            <div className="mt-10">
              <h3 className={`${SERIF} mb-3 text-base italic text-[#5b584f]`}>Best suited crops</h3>
              <Ranking results={uploadResults} />
            </div>
          )}

          {Object.keys(extracted).length > 0 && (
            <div className="mt-10">
              <h3 className={`${SERIF} mb-3 text-base italic text-[#5b584f]`}>What we read from your report</h3>
              <dl className="grid grid-cols-2 border-l border-t border-[#d8cfbd] sm:grid-cols-3">
                {Object.entries(extracted).map(([key, val]) => (
                  <div key={key} className="border-b border-r border-[#d8cfbd] px-4 py-3">
                    <dt className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#8a8678]">{key}</dt>
                    <dd className={`${SERIF} mt-1 text-xl tabular-nums`}>{val || '—'}</dd>
                  </div>
                ))}
              </dl>
              {usedDefaults.length > 0 && (
                <p className="mt-3 text-xs leading-relaxed text-[#8a8678]">
                  Not found in the report, so typical values were used for: {usedDefaults.join(', ')}.
                </p>
              )}
            </div>
          )}
        </section>

        {/* 02 Manual */}
        <section>
          <SectionLabel no="02">Or enter values by hand</SectionLabel>
          <form onSubmit={handlePredict}>
            <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
              {FIELDS.map((f) => (
                <label key={f.name} className="block">
                  <span className="flex items-baseline justify-between text-xs text-[#5b584f]">
                    <span className="font-medium">{f.label}</span>
                    <span className="text-[#8a8678]">{f.unit}</span>
                  </span>
                  <input
                    name={f.name}
                    type="number"
                    step="0.01"
                    required
                    value={formData[f.name]}
                    onChange={(e) => setFormData({ ...formData, [f.name]: e.target.value })}
                    className={`${SERIF} mt-1 w-full border-0 border-b border-[#bdb39f] bg-transparent px-0 py-2 text-xl text-[#2b2a26] outline-none transition placeholder:text-[#c9c0ad] focus:border-[#4a5d3a]`}
                    placeholder="0"
                  />
                </label>
              ))}
            </div>
            <button
              type="submit"
              disabled={predictLoading}
              className="mt-8 w-full rounded-sm bg-[#4a5d3a] px-5 py-3.5 text-sm font-medium text-[#f4efe6] transition hover:bg-[#2b2a26] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {predictLoading ? 'Working it out…' : 'Predict crop'}
            </button>
          </form>

          {topResults.length > 0 && (
            <div className="mt-10">
              <h3 className={`${SERIF} mb-3 text-base italic text-[#5b584f]`}>Best suited crops</h3>
              <Ranking results={topResults} />
            </div>
          )}
        </section>
      </div>

      {/* Chat */}
      <button
        onClick={() => setChatOpen(!chatOpen)}
        className="fixed bottom-6 right-6 z-50 rounded-full bg-[#2b2a26] px-5 py-3 text-sm font-medium text-[#f4efe6] shadow-md transition hover:bg-[#a1552f]"
      >
        {chatOpen ? 'Close' : 'Ask Dhara'}
      </button>

      {chatOpen && (
        <div className="fixed bottom-20 right-6 z-50 flex h-[26rem] w-[20rem] flex-col overflow-hidden rounded-sm border border-[#2b2a26] bg-[#f9f6ef] shadow-xl">
          <div className="flex items-baseline justify-between border-b border-[#d8cfbd] px-4 py-3">
            <span className={`${SERIF} text-base font-medium`}>Ask Dhara</span>
            <span className="text-[11px] text-[#8a8678]">Crop &amp; soil questions</span>
          </div>
          <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
            {chatMessages.length === 0 && (
              <p className={`${SERIF} text-sm italic text-[#8a8678]`}>
                Ask anything about crops, soil or seasons.
              </p>
            )}
            {chatMessages.map((msg, index) => (
              <div key={index}>
                <div className={`text-[11px] font-medium uppercase tracking-[0.14em] ${msg.sender === 'You' ? 'text-[#8a8678]' : 'text-[#4a5d3a]'}`}>
                  {msg.sender}
                </div>
                <div className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-[#2b2a26]">{msg.text}</div>
              </div>
            ))}
            <div ref={messagesEndRef} />
          </div>
          <div className="flex items-center gap-3 border-t border-[#d8cfbd] px-4 py-3">
            <input
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleChatSend()}
              placeholder="Type a question…"
              className="flex-1 border-0 bg-transparent text-sm text-[#2b2a26] outline-none placeholder:text-[#b3a994]"
            />
            <button
              onClick={handleChatSend}
              className="text-sm font-medium text-[#4a5d3a] transition hover:text-[#a1552f]"
            >
              Send
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export default Home