# **Task Scheduler for Deferred Execution**

This module provides a simple task scheduling system that allows deferring function execution based on priority. Tasks are processed only when `tasksEnabled` is `true`, ensuring that the system can temporarily halt processing during critical operations like user interactions.

## **Installation & Import**

```ts
import { setTasksEnabled, clearTasks, scheduleTask } from './taskScheduler';
```

## **API Reference**

### **`scheduleTask(callback: Task, priority?: 'high' | 'low')`**

Schedules a function to run later, either at **high** or **low** priority.

- **High-priority tasks** are added to the front of the queue and processed first.
- **Low-priority tasks** are added to the back of the queue.

#### **Parameters**

| Parameter  | Type                  | Default      | Description                        |
| ---------- | --------------------- | ------------ | ---------------------------------- | ----------------------------------------------------------- |
| `callback` | `Task` (`() => void`) | **Required** | The function to be executed later. |
| `priority` | `'high'               | 'low'`       | `'low'`                            | Determines whether the task is queued at the front or back. |

#### **Example Usage**

```ts
scheduleTask(() => console.log('Low-priority task'), 'low');
scheduleTask(() => console.log('High-priority task'), 'high');
```

---

### **`setTasksEnabled(enabled: boolean): void`**

Enables or disables task processing.

- When **`false`**, tasks remain in the queue but are not executed, including one whose delay is already running.
- When **`true`**, queued tasks begin processing again.

#### **Parameters**

| Parameter | Type      | Description                                              |
| --------- | --------- | -------------------------------------------------------- |
| `enabled` | `boolean` | `true` to enable task processing, `false` to disable it. |

#### **Example Usage**

```ts
setTasksEnabled(false); // Pause task execution
setTasksEnabled(true); // Resume task execution
```

This maybe useful to do when navigating to a new page and you can enable tasks again onMount of a new page.

---

### **`clearTasks(): void`**

Clears all pending tasks from the queue.

#### **Example Usage**

```ts
clearTasks(); // Removes all scheduled tasks
```

---

## **Task Processing Behavior**

Tasks are processed when `tasksEnabled` is `true`, one at a time: the queue runs **one task per `Config.taskDelay`** (16ms by default: one per frame), however many are waiting and however often a task schedules another. A list of 100 items loaded one per task therefore takes about 1.6 seconds at the default; raise `Config.taskDelay` to leave more room between tasks on a slow device.

Additionally, `tasksEnabled` is automatically **disabled during keypresses** and re-enabled when the renderer is idle. This behavior ensures smooth UI updates without interference from background tasks.

Both renderers report `idle` the same way: once what is shown has stopped changing, and again each time it stops after changing. A running animation, a looping one included, holds it off. The WebGL renderer raises it when its frame loop stops; the [DOM renderer](/articles/domrenderer.md) raises it on the first animation frame that saw no write to the page and no running animation since the frame before.

### **Automatic Task Disabling on Keypress**

```ts
createRenderEffect(() => {
  activeElement(); // Triggers when focus changes due to user input
  tasksEnabled = false; // Disable task execution while user interacts
});
```

## **Full Example**

```ts
import { scheduleTask, setTasksEnabled, clearTasks } from './taskScheduler';

setTasksEnabled(true); // Enable task processing

scheduleTask(() => console.log('Task 1 - Low priority'), 'low');
scheduleTask(() => console.log('Task 2 - High priority'), 'high');

setTimeout(() => {
  console.log('Disabling tasks temporarily');
  setTasksEnabled(false);

  setTimeout(() => {
    console.log('Re-enabling tasks');
    setTasksEnabled(true);
  }, 500);
}, 1000);
```
