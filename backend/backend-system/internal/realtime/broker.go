package realtime

import "sync"

const subscriberBufferSize = 16

type Event struct {
	Type string
	Data any
}

type Broadcaster interface {
	Publish(eventType string, data any)
}

// Broker fans out domain events to active SSE subscribers without blocking writers.
type Broker struct {
	mu          sync.RWMutex
	subscribers map[chan Event]struct{}
}

func NewBroker() *Broker {
	return &Broker{
		subscribers: make(map[chan Event]struct{}),
	}
}

func (b *Broker) Subscribe() (<-chan Event, func()) {
	ch := make(chan Event, subscriberBufferSize)
	b.mu.Lock()
	b.subscribers[ch] = struct{}{}
	b.mu.Unlock()

	unsubscribe := func() {
		b.mu.Lock()
		if _, ok := b.subscribers[ch]; ok {
			delete(b.subscribers, ch)
			close(ch)
		}
		b.mu.Unlock()
	}

	return ch, unsubscribe
}

func (b *Broker) Publish(eventType string, data any) {
	evt := Event{Type: eventType, Data: data}
	b.mu.RLock()
	defer b.mu.RUnlock()

	for ch := range b.subscribers {
		select {
		case ch <- evt:
		default:
			// Drop for slow consumers so HTTP ingestion never stalls.
		}
	}
}
