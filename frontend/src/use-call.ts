import { useEffect, useRef, useState } from 'react'
import { api, errorMessage } from './api'
import type { Call } from './messages'

type WireSignal = {
  id: string
  kind: 'offer' | 'answer' | 'ice'
  payload: string
}
export function useCall({
  path,
  token,
  owner,
  current,
  writable,
}: {
  path: string
  token: string
  owner: string
  current?: Call
  writable: boolean
}) {
  const pc = useRef<RTCPeerConnection | undefined>(undefined)
  const local = useRef<MediaStream | undefined>(undefined)
  const remote = useRef<MediaStream | undefined>(undefined)
  const mediaVersion = useRef(0)
  const wasRinging = useRef(false)
  const localVideo = useRef<HTMLVideoElement>(null)
  const remoteVideo = useRef<HTMLVideoElement>(null)
  const remoteAudio = useRef<HTMLAudioElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [mic, setMic] = useState(true)
  const [camera, setCamera] = useState(true)
  const [connection, setConnection] = useState('Connecting')
  const [tick, setTick] = useState(Date.now())
  const [cancelled, setCancelled] = useState('')
  const latest = useRef(current)
  latest.current = current

  function closeMedia() {
    ++mediaVersion.current
    pc.current?.close()
    pc.current = undefined
    local.current?.getTracks().forEach((track) => track.stop())
    local.current = undefined
    remote.current = undefined
    for (const element of [
      localVideo.current,
      remoteVideo.current,
      remoteAudio.current,
    ])
      if (element) element.srcObject = null
  }
  async function media(kind: Call['kind']) {
    if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection)
      throw Error('Calls need a supported browser and HTTPS.')
    const version = mediaVersion.current
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: kind === 'video',
    })
    if (version !== mediaVersion.current) {
      stream.getTracks().forEach((track) => track.stop())
      throw Error('Call was cancelled.')
    }
    local.current = stream
    setMic(true)
    setCamera(true)
  }
  function callPath(id: string) {
    return path + '/calls/' + encodeURIComponent(id)
  }
  async function start(kind: Call['kind']) {
    setBusy(true)
    setError('')
    setCancelled('')
    try {
      await media(kind)
      await api(path + '/calls', token, 'POST', { kind })
    } catch (failure) {
      closeMedia()
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }
  async function action(call: Call, name: string) {
    setError('')
    if (name === 'end' || name === 'cancel') {
      setCancelled(call.id)
      closeMedia()
    }
    try {
      await api(callPath(call.id) + '/state/' + name, token, 'POST')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }
  async function accept(call: Call) {
    setBusy(true)
    setError('')
    setCancelled('')
    try {
      await media(call.kind)
      await api(callPath(call.id) + '/state/accept', token, 'POST')
    } catch (failure) {
      closeMedia()
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    const timer = window.setInterval(() => setTick(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => {
    return () => {
      const active = latest.current
      const name =
        active?.status === 'active'
          ? 'end'
          : active?.caller === owner && active?.status === 'ringing'
            ? 'cancel'
            : undefined
      if (active && name)
        void api(
          path + '/calls/' + encodeURIComponent(active.id) + '/state/' + name,
          token,
          'POST',
        ).catch(() => {})
      closeMedia()
    }
  }, [path, token, owner])

  useEffect(() => {
    if (!current || !writable || current.id === cancelled) {
      if (current || pc.current || wasRinging.current) closeMedia()
      wasRinging.current = false
      return
    }
    if (current.status !== 'active') {
      wasRinging.current = true
      return
    }
    wasRinging.current = false
    const activeId = current.id
    if (!local.current) {
      setError('Call media is no longer available. Start a new call.')
      void action(current, 'end')
      return
    }
    let disposed = false
    let interval: number | undefined
    let deadline: number | undefined
    let processing = false
    let failures = 0
    const seen = new Set<string>()
    const queued: RTCIceCandidateInit[] = []
    const send = (kind: WireSignal['kind'], payload: unknown) =>
      api(callPath(activeId) + '/signals', token, 'POST', {
        kind,
        payload: JSON.stringify(payload),
      })
    const stopped = (message: string) => {
      if (disposed) return
      setError(message)
      setConnection('Disconnected')
      setCancelled(activeId)
      closeMedia()
      void api(callPath(activeId) + '/state/end', token, 'POST').catch(() => {})
    }

    async function connect() {
      try {
        const iceServers = await api<RTCIceServer[]>(path + '/ice', token)
        if (disposed || !local.current) return
        const peer = new RTCPeerConnection({ iceServers })
        pc.current = peer
        deadline = window.setTimeout(() => {
          if (peer.connectionState !== 'connected')
            stopped(
              'Could not connect to your partner. Check your network and try again.',
            )
        }, 26000)
        if (localVideo.current) localVideo.current.srcObject = local.current
        local.current
          .getTracks()
          .forEach((track) => peer.addTrack(track, local.current!))
        peer.ontrack = (event) => {
          const incoming = event.streams[0] || new MediaStream([event.track])
          remote.current = incoming
          if (remoteVideo.current) remoteVideo.current.srcObject = incoming
          if (remoteAudio.current) remoteAudio.current.srcObject = incoming
        }
        peer.onicecandidate = (event) => {
          if (!disposed && event.candidate)
            void send('ice', event.candidate.toJSON()).catch(() => {})
        }
        peer.onconnectionstatechange = () => {
          if (disposed) return
          if (peer.connectionState === 'connected' && deadline)
            clearTimeout(deadline)
          setConnection(
            peer.connectionState === 'connected'
              ? 'Connected'
              : peer.connectionState === 'disconnected'
                ? 'Reconnecting'
                : 'Connecting',
          )
          if (peer.connectionState === 'failed')
            stopped(
              'The peer connection failed. Check your network or TURN settings and try again.',
            )
        }
        if (current!.caller === owner) {
          await peer.setLocalDescription(await peer.createOffer())
          await send('offer', peer.localDescription?.toJSON())
        }
        const synchronize = async () => {
          if (processing || disposed) return
          processing = true
          try {
            const signals = await api<WireSignal[]>(
              callPath(activeId) + '/signals',
              token,
            )
            if (disposed) return
            failures = 0
            for (const signal of signals) {
              if (seen.has(signal.id)) continue
              if (signal.kind === 'ice') {
                const candidate = JSON.parse(
                  signal.payload,
                ) as RTCIceCandidateInit
                if (peer.remoteDescription)
                  await peer.addIceCandidate(candidate).catch(() => {})
                else queued.push(candidate)
              } else {
                if (!peer.remoteDescription) {
                  await peer.setRemoteDescription(
                    JSON.parse(signal.payload) as RTCSessionDescriptionInit,
                  )
                  for (const candidate of queued.splice(0))
                    await peer.addIceCandidate(candidate).catch(() => {})
                  if (signal.kind === 'offer') {
                    await peer.setLocalDescription(await peer.createAnswer())
                    await send('answer', peer.localDescription?.toJSON())
                  }
                }
              }
              seen.add(signal.id)
            }
          } catch {
            if (++failures >= 5)
              stopped(
                'The signaling connection was interrupted. Start the call again.',
              )
          } finally {
            processing = false
          }
        }
        interval = window.setInterval(() => void synchronize(), 700)
        void synchronize()
      } catch (failure) {
        stopped(errorMessage(failure))
      }
    }
    setConnection('Connecting')
    void connect()
    return () => {
      disposed = true
      if (interval) clearInterval(interval)
      if (deadline) clearTimeout(deadline)
      closeMedia()
    }
  }, [current?.id, current?.status, owner, path, token, writable, cancelled])

  const seconds =
    Math.max(
      0,
      Math.floor((tick - Date.parse(current?.connected_at || '')) / 1000),
    ) || 0
  return {
    busy,
    error,
    start,
    action,
    accept,
    mic,
    camera,
    connection,
    localVideo,
    remoteVideo,
    remoteAudio,
    duration:
      Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0'),
    toggleMic: () => {
      local.current?.getAudioTracks().forEach((track) => {
        track.enabled = !mic
      })
      setMic(!mic)
    },
    toggleCamera: () => {
      local.current?.getVideoTracks().forEach((track) => {
        track.enabled = !camera
      })
      setCamera(!camera)
    },
  }
}
