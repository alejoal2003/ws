// src/app/services/websocket.service.ts
import { Injectable, OnDestroy } from '@angular/core'
import { webSocket, WebSocketSubject } from 'rxjs/webSocket'
import { Observable, Subject, timer, Subscription } from 'rxjs'
import { retryWhen, delayWhen, tap } from 'rxjs/operators'

export interface WSMessage {
	type?: string
	messageType?: string
	payload?: any
}

export interface WSStats {
	messageCount: number
	connectedUsers: number
	disconnectedUsers: number
}

@Injectable({
	providedIn: 'root',
})
export class WebsocketService implements OnDestroy {
	private socket: WebSocketSubject<WSMessage> | null = null
	private url = 'ws://localhost:8080'
	private reconnectDelay = 3000

	private connectionStatus$ = new Subject<boolean>()
	private incoming$ = new Subject<WSMessage>()
	private stats$ = new Subject<WSStats>()
	
	private manualClose = false
	private sub?: Subscription

	public messages$(): Observable<WSMessage> {
		return this.incoming$.asObservable()
	}

	public status$(): Observable<boolean> {
		return this.connectionStatus$.asObservable()
	}

	public statistics$(): Observable<WSStats> {
		return this.stats$.asObservable()
	}

	constructor() {
		this.connect()
	}

	connect() {
		this.manualClose = false
		this.socket = webSocket<WSMessage>({
			url: this.url,
			openObserver: {
				next: () => {
					console.log('✅ Conectado al servidor WebSocket')
					this.connectionStatus$.next(true)
				},
			},
			closeObserver: {
				next: () => {
					console.log('⚠️ Conexión perdida. Reintentando...')
					this.connectionStatus$.next(false)
					if (!this.manualClose) {
						setTimeout(() => this.connect(), this.reconnectDelay)
					}
				},
			},
		})

		this.sub = this.socket
			.pipe(
				retryWhen((errors) =>
					errors.pipe(
						tap((err) => {
							console.warn('[WS] socket error', err)
							this.connectionStatus$.next(false)
						}),
						delayWhen(() => timer(this.reconnectDelay))
					)
				)
			)
			.subscribe(
				(msg) => {
					// Manejar mensajes de estadísticas
					if (msg.type === 'stats') {
						this.stats$.next(msg.payload as WSStats)
					} else {
						this.incoming$.next(msg)
					}
				},
				(err) => {
					console.error('[WS] subscription error', err)
				}
			)
	}

	sendMessage(data: any) {
		if (this.socket) {
			this.socket.next({ type: 'message', payload: data })
		}
	}

	public send(msg: WSMessage) {
		try {
			if (this.socket) {
				this.socket.next(msg)
			} else {
				console.warn('[WS] socket not ready')
			}
		} catch (e) {
			console.error('[WS] send error', e)
		}
	}

	public close() {
		this.manualClose = true
		if (this.socket) {
			this.socket.complete()
		}
		this.connectionStatus$.next(false)
		if (this.sub) this.sub.unsubscribe()
	}

	ngOnDestroy(): void {
		this.close()
		this.incoming$.complete()
		this.connectionStatus$.complete()
		this.stats$.complete()
	}
}
