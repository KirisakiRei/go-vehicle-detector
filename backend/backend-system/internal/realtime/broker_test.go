package realtime

import (
	"testing"
	"time"
)

func TestBrokerPublishSubscribeAndUnsubscribe(t *testing.T) {
	broker := NewBroker()
	ch, unsubscribe := broker.Subscribe()

	broker.Publish("crossing_event", map[string]string{"camera_id": "cam-1"})

	select {
	case evt := <-ch:
		if evt.Type != "crossing_event" {
			t.Fatalf("expected crossing_event, got %q", evt.Type)
		}
	case <-time.After(time.Second):
		t.Fatal("timed out waiting for published event")
	}

	unsubscribe()
	if _, ok := <-ch; ok {
		t.Fatal("expected channel to be closed after unsubscribe")
	}

	// Publishing after unsubscribe must not panic.
	broker.Publish("crossing_event", nil)
}

func TestBrokerDropsSlowSubscriberWithoutBlocking(t *testing.T) {
	broker := NewBroker()
	_, unsubscribe := broker.Subscribe()
	defer unsubscribe()

	for range subscriberBufferSize + 10 {
		broker.Publish("camera_heartbeat", "ok")
	}
}
