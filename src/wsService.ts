import { io, Socket } from 'socket.io-client'
import { botConfig } from './api/request'
import { login } from './api/user'

type EventHandler = (payload: any) => void

class GlobalWSService {
  socket: Socket | null = null
  private handlers: Record<string, EventHandler[]> = {}

  /** 延迟初始化 WS，登录后调用 */
  async init(account: string, password: string, userId: string, host: string): Promise<Socket> {
    if (!botConfig.token) {
      const res = await login({ account, password })
      const token = res.data?.data?.token
      if (!token) {
        throw new Error('SCBBS 登录失败：响应中没有 token')
      }
      botConfig.token = token
    }

    if (this.socket) {
      this.socket.auth = { userId, token: botConfig.token }
      if (!this.socket.connected) {
        this.socket.connect()
      }
      return this.socket
    }

    this.socket = io(host, {
      auth: { userId, token: botConfig.token },
      transports: ['websocket'],
    })

    this.socket.on('connect', () => {
      console.log('✅ WS connected:', this.socket?.id)
    })

    this.socket.on('disconnect', (reason) => {
      console.log('❌ WS disconnected:', reason)
    })

    this.socket.on('connect_error', (error) => {
      console.error('❌ WS connect_error:', {
        message: error.message,
        name: error.name,
        data: (error as any).data,
      })
    })

    this.socket.onAny((event, payload) => {
      this.dispatch(event, payload)
    })

    return this.socket
  }

  /** 注册事件回调 */
  on(event: string, handler: EventHandler) {
    if (!this.handlers[event]) this.handlers[event] = []
    this.handlers[event].push(handler)
  }

  /** 内部分发事件 */
  private dispatch(event: string, payload: any) {
    // 调用所有回调
    if (this.handlers[event]) this.handlers[event].forEach((h) => h(payload))

    // chatMessage 默认存 store
    // if (event === 'chatMessage') {
    //   this.chatStore.pushMessage(String(payload.fromUserId), payload)
    // }
  }

  /** 向后端发消息 */
  emit(event: string, payload: any) {
    this.socket?.emit(event, payload)
  }

  /** 取消订阅 */
  off(event: string, handler: EventHandler) {
    if (!this.handlers[event]) return
    this.handlers[event] = this.handlers[event].filter((h) => h !== handler)
  }

  /** 判断是否已经初始化 */
  isConnected() {
    return !!this.socket?.connected
  }
}

export const wsService = new GlobalWSService()
