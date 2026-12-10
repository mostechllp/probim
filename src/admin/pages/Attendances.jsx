/* eslint-disable react-hooks/exhaustive-deps */
import { useEffect, useRef, useState, useCallback, useMemo } from "react";
import { useDispatch, useSelector } from "react-redux";
import Calendar from "react-calendar";
import "react-calendar/dist/Calendar.css";
import { showToast } from "../../components/common/Toast";
import {
  fetchAttendanceRecords,
  fetchPunchInToday,
  fetchPunchInYesterday,
  fetchPunchOutToday,
  fetchLateComers,
  fetchAbsentees,
  fetchAttendanceStats,
  deleteAttendance,
  updateAttendance,
  createManualAttendance,
  fetchAttendanceById,
} from "../store/slices/attendanceSlice";
import { fetchEmployees } from "../store/slices/employeeSlice";
import { FileEdit, FilePlus, Trash } from "lucide-react";
import ManualAttendanceModal from "../components/attendance/ManualAttendanceModal";

// ─── Status helpers ─────────────────────────────────────────────────────
const getStatusColor = (status) => {
  if (!status) return "bg-gray-200 dark:bg-gray-600";

  const statusLower = status.toLowerCase().trim();

  if (
    statusLower === "present" ||
    statusLower === "presentt" ||
    statusLower === "ontime" ||
    statusLower === "on time"
  )
    return "bg-green-500";
  if (statusLower === "absent" || statusLower === "absentee")
    return "bg-red-500";
  if (statusLower === "late") return "bg-yellow-500";
  if (statusLower === "half day" || statusLower === "halfday")
    return "bg-blue-500";
  if (statusLower === "full day" || statusLower === "fullday")
    return "bg-purple-500";
  if (statusLower === "weekly off" || statusLower === "weeklyoff")
    return "bg-pink-500";
  if (statusLower === "holiday") return "bg-emerald-500";
  if (statusLower === "leave") return "bg-orange-500";

  return "bg-gray-400";
};

// Date helpers
const parseDateFromString = (dateStr) => {
  if (!dateStr) return null;

  if (dateStr.includes("/")) {
    const parts = dateStr.split("/");
    if (parts.length === 3) {
      const day = parseInt(parts[0]);
      const month = parseInt(parts[1]) - 1;
      const year = parseInt(parts[2]);
      return new Date(year, month, day);
    }
  }

  const date = new Date(dateStr);
  if (!isNaN(date.getTime())) return date;

  return null;
};

const formatDateToDDMMYYYY = (date) => {
  if (!date) return "";
  const d = date instanceof Date ? date : new Date(date);
  if (isNaN(d.getTime())) return "";
  const day = String(d.getDate()).padStart(2, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
};

const formatDateToDisplay = (dateStr) => {
  if (!dateStr) return "";
  if (dateStr.includes("/")) return dateStr;
  if (dateStr.includes("-")) {
    const parts = dateStr.split("-");
    if (parts.length === 3) {
      return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
  }
  return dateStr;
};

// ─── Deletable check (only real attendance records can be deleted) ──────
const NON_DELETABLE_STATUSES = [
  "absent",
  "absentee",
  "weekly off",
  "weeklyoff",
  "holiday",
  "leave",
];

const getStatusString = (record) => {
  if (!record) return "";
  if (record.status) return String(record.status).toLowerCase().trim();
  if (
    record.punch_in &&
    record.punch_in !== "--" &&
    record.punch_in !== "-" &&
    record.punch_in !== ""
  ) {
    if (record.lateBy && record.lateBy > 0) return "late";
    return "present";
  }
  return "absent";
};

const isDeletableRecord = (record) => {
  if (!record) return false;
  const rowId = record.attendance_id ?? record.id;
  if (rowId === null || rowId === undefined) return false;
  const status = getStatusString(record);
  return !NON_DELETABLE_STATUSES.includes(status);
};

const findEmployeeOption = (record, options) => {
  const same = (a, b) =>
    a != null && a !== "" && b != null && String(a) === String(b);

  const userId = record.user_id ?? record.userid ?? record.raw?.user?.id;
  const empId = record.employee_id ?? record.raw?.employee_id;
  const code = record.employee_code;
  const name = String(record.name || record.employee_name || "").trim().toLowerCase();
  const byName = options.filter((o) => o.name.trim().toLowerCase() === name);

  return (
    options.find((o) => same(o.user_id, userId)) ||
    options.find((o) => same(o.id, empId)) ||
    options.find((o) => same(o.code, code)) ||
    (byName.length === 1 ? byName[0] : null)
  );
};

// ─── Component ──────────────────────────────────────────────────────────
const Attendances = () => {
  const dispatch = useDispatch();
  const { records, punchInToday, lateComers, absentees, loading, stats } =
    useSelector((state) => state.attendance);
  const { employees } = useSelector(
    (state) => state.employees || { employees: [] },
  );

  const [selectedDate, setSelectedDate] = useState(new Date());
  const [selectedMonth, setSelectedMonth] = useState(new Date());
  const [showDayModal, setShowDayModal] = useState(false);
  const [showMonthModal, setShowMonthModal] = useState(false);
  const [dayData, setDayData] = useState([]);
  const [monthData, setMonthData] = useState([]);
  const [employeeFilter, setEmployeeFilter] = useState("all");
  const [pendingDate, setPendingDate] = useState(null);
  const [pendingDayModal, setPendingDayModal] = useState(false);
  const [editFetching, setEditFetching] = useState(false);

  // ─── Manual Add/Edit/Delete state ──────────────────────────────
  const [showManualModal, setShowManualModal] = useState(false);
  const [manualPrefill, setManualPrefill] = useState(null);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [manualSubmitting, setManualSubmitting] = useState(false);
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [deleteSubmitting, setDeleteSubmitting] = useState(false);

  const calendarRef = useRef(null);

  // ─── Build unique employees from records ─────────────────────────────
  const uniqueEmployeesMap = new Map();
  const safeRecords = Array.isArray(records) ? records : [];

  safeRecords.forEach((record) => {
    let name = record.name || record.employee_name || record.employeeName;
    if (!name && record.user) {
      if (record.user.employee) {
        name =
          `${record.user.employee.first_name || ""} ${record.user.employee.last_name || ""}`.trim() ||
          record.user.employee.employee_id;
      }
      if (!name && record.user.username) {
        name = record.user.username;
      }
    }

    const id =
      record.employee_id ||
      record.user_id ||
      record.userid ||
      record.id ||
      record.user?.id;

    const employeeName = name || `Employee #${record.employee_id || record.id}`;

    if (id && employeeName && !uniqueEmployeesMap.has(employeeName)) {
      uniqueEmployeesMap.set(employeeName, { id, name: employeeName });
    }
  });

  const uniqueEmployees = Array.from(uniqueEmployeesMap.values());

  // ─── Employee options for manual modal ───────────────────────────────
  const employeeOptions = useMemo(() => {
    const list = Array.isArray(employees) ? employees : [];
    const mapped = list.length
      ? list.map((e) => {
          const id = e.id ?? e.user_id ?? e.userid ?? e.user?.id ?? null;
          return {
            id: id !== null ? String(id) : "",
            user_id: e.user_id ?? e.userid ?? e.user?.id ?? null,
            code: e.employee_id ?? null,
            name:
              e.name ||
              `${e.first_name || ""} ${e.last_name || ""}`.trim() ||
              e.email ||
              `Employee #${id}`,
          };
        })
      : uniqueEmployees.map((e) => ({
          id: String(e.id),
          user_id: e.user_id ?? null,
          code: null,
          name: e.name,
        }));
    return mapped.filter((e) => e.id);
  }, [employees, uniqueEmployees]);

  // ─── Data fetching ────────────────────────────────────────────────────
  useEffect(() => {
    const year = selectedMonth.getFullYear();
    const month = selectedMonth.getMonth() + 1;
    const monthParam = `${year}-${String(month).padStart(2, "0")}`;

    dispatch(
      fetchAttendanceRecords({
        page: 1,
        per_page: 2000,
        month: monthParam,
      }),
    );

    dispatch(fetchAttendanceStats());
    dispatch(fetchPunchInToday());
    dispatch(fetchPunchInYesterday());
    dispatch(fetchPunchOutToday());
    dispatch(fetchLateComers());
    dispatch(fetchAbsentees());
    dispatch(fetchEmployees());
  }, [dispatch, selectedMonth]);

  useEffect(() => {
    if (pendingDate && pendingDayModal) {
      const dateStr = formatDateToDDMMYYYY(pendingDate);
      const dayRecords = safeRecords.filter((r) => {
        const recordDate = r.date || r.log_date || r.attendance_date;
        return (
          recordDate === dateStr || formatDateToDDMMYYYY(recordDate) === dateStr
        );
      });

      if (dayRecords.length > 0) {
        setDayData(dayRecords);
        setSelectedDate(pendingDate);
        setShowDayModal(true);
        setPendingDayModal(false);
        setPendingDate(null);
      } else {
        setPendingDayModal(false);
        setPendingDate(null);
      }
    }
  }, [safeRecords, pendingDate, pendingDayModal]);

  // ─── Status helpers ──────────────────────────────────────────────────
  const formatStatus = (status) => {
    if (!status) return "";

    const normalized = String(status).trim().toLowerCase();

    if (normalized === "weeklyoff" || normalized === "weekly off") {
      return "Weekly Off";
    }
    if (normalized === "halfday" || normalized === "half day") {
      return "Half Day";
    }
    if (normalized === "fullday" || normalized === "full day") {
      return "Full Day";
    }
    return normalized.charAt(0).toUpperCase() + normalized.slice(1);
  };

  const getRecordStatus = (record) => {
    if (record.status) return record.status;
    if (
      record.punch_in &&
      record.punch_in !== "--" &&
      record.punch_in !== "-" &&
      record.punch_in !== ""
    ) {
      if (record.lateBy && record.lateBy > 0) return "Late";
      return "Present";
    }
    return "Absent";
  };

  const isPresentStatus = (status) => {
    const s = String(status || "").toLowerCase();
    return (
      s === "present" ||
      s === "full day" ||
      s === "fullday" ||
      s === "half day" ||
      s === "halfday"
    );
  };

  // ─── Formatting helpers ──────────────────────────────────────────────
  const formatDateForInput = (dateStr) => {
    if (!dateStr) return "";
    if (dateStr.includes("-")) {
      const parts = dateStr.split("-");
      if (parts[0].length === 4) return dateStr;
      if (parts[2]?.length === 4) return `${parts[2]}-${parts[1]}-${parts[0]}`;
    }
    if (dateStr.includes("/")) {
      const parts = dateStr.split("/");
      if (parts[2]?.length === 4) return `${parts[2]}-${parts[1]}-${parts[0]}`;
    }
    const d = new Date(dateStr);
    if (!isNaN(d.getTime()))
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    return "";
  };

  const refreshCalendarData = () => {
    const year = selectedMonth.getFullYear();
    const month = String(selectedMonth.getMonth() + 1).padStart(2, "0");
    dispatch(
      fetchAttendanceRecords({
        page: 1,
        per_page: 2000,
        month: `${year}-${month}`,
      }),
    );
    dispatch(fetchAttendanceStats());
  };

  // ─── Modal openers ───────────────────────────────────────────────────
   const openManualModal = () => {
    setSelectedRecord(null);
    setManualPrefill(null); // ✅ Clear prefill for manual "Add" button
    setShowManualModal(true);
  };

  const openAddForEmployee = (record) => {
  const emp = findEmployeeOption(record, employeeOptions);

  if (!emp) {
    console.log("No employee match:", record.raw, employeeOptions);
  }

  setSelectedRecord(null);
  setManualPrefill({
    mode: "add",
    employee_id: emp?.id ?? "",
    date: record.date || record.log_date || record.attendance_date,
    punch_in: "",
    punch_out: "",
    location: null,
  });
  setShowManualModal(true);
};

  const openEditAttendanceModal = async (record) => {
    const realId = record.attendance_id ?? record.id ?? null;

    // Nothing to fetch from API → still open the edit modal so the admin
    // can CREATE an attendance for that day using the same form.
    if (realId === null || realId === undefined) {
      setSelectedRecord(record);
      setShowEditModal(true);
      return;
    }

    setSelectedRecord(null);
    setEditFetching(true);

    try {
      const fresh = await dispatch(fetchAttendanceById(realId)).unwrap();
      setSelectedRecord({
        ...record,
        ...fresh,
        id: fresh?.id ?? realId,
      });
      setShowEditModal(true);
    } catch (err) {
      console.warn(
        "[Attendances] fetchAttendanceById failed, falling back to row data:",
        err,
      );
      showToast(
        typeof err === "string"
          ? err
          : err?.message || "Failed to load full attendance details",
        "warning",
      );
      setSelectedRecord(record);
      setShowEditModal(true);
    } finally {
      setEditFetching(false);
    }
  };

  const openDeleteModal = (record) => {
    if (!isDeletableRecord(record)) {
      showToast(
        "This row has no attendance record to delete.",
        "info",
      );
      return;
    }
    setSelectedRecord(record);
    setShowDeleteModal(true);
  };

  // ─── Submit handlers ─────────────────────────────────────────────────
  const handleManualSubmit = async (payload) => {
    setManualSubmitting(true);
    try {
      await dispatch(createManualAttendance(payload)).unwrap();
      showToast("Attendance created successfully!", "success");
      setShowManualModal(false);
      refreshCalendarData();
    } catch (err) {
      showToast(
        typeof err === "string" ? err : err?.message || "Creation failed",
        "error",
      );
    } finally {
      setManualSubmitting(false);
    }
  };

    const handleEditSubmit = async (payload) => {
    if (!selectedRecord) return;
    setEditSubmitting(true);
    try {
      await dispatch(
        updateAttendance({ id: selectedRecord.id, data: payload }),
      ).unwrap();
      showToast("Attendance updated successfully!", "success");
      setShowEditModal(false);
      setSelectedRecord(null);
      refreshCalendarData();
      
      // ✅ Reload the page so the calendar re-fetches fresh data from the API
      setTimeout(() => {
        window.location.reload();
      }, 500); 
      
    } catch (err) {
      showToast(
        typeof err === "string" ? err : err?.message || "Update failed",
        "error",
      );
    } finally {
      setEditSubmitting(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!selectedRecord) return;

    setDeleteSubmitting(true);
    try {
      await dispatch(deleteAttendance(selectedRecord.id)).unwrap();
      showToast("Attendance deleted successfully!", "success");
      setShowDeleteModal(false);
      setSelectedRecord(null);
      refreshCalendarData();
      setTimeout(() => {
        window.location.reload();
      }, 500); 
    } catch (err) {
      showToast(
        typeof err === "string" ? err : err?.message || "Delete failed",
        "error",
      );
    } finally {
      setDeleteSubmitting(false);
    }
  };

  // ─── Calendar tiles ──────────────────────────────────────────────────
  const { tileContent, tileClassName } = useMemo(() => {
    const getDayStatusFn = (date) => {
      const dateStrDDMMYYYY = formatDateToDDMMYYYY(date);
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, "0");
      const day = String(date.getDate()).padStart(2, "0");
      const dateStrApi = `${year}-${month}-${day}`;

      const dayRecords = safeRecords.filter((r) => {
        const recordDate = r.date || r.log_date || r.attendance_date;
        if (!recordDate) return false;
        const recordDateStr = String(recordDate);
        return (
          recordDateStr === dateStrDDMMYYYY ||
          recordDateStr === dateStrApi ||
          formatDateToDDMMYYYY(recordDateStr) === dateStrDDMMYYYY
        );
      });

      if (dayRecords.length === 0) {
        return { status: "no-data", count: 0, records: [] };
      }

      const apiStatus =
        dayRecords[0].status || dayRecords[0].attendance_status || "";

      return {
        status: apiStatus,
        displayStatus: formatStatus(apiStatus),
        count: dayRecords.length,
        records: dayRecords,
      };
    };

    const tileContentFn = ({ date, view }) => {
      if (view !== "month") return null;
      const dayInfo = getDayStatusFn(date);
      if (dayInfo.status === "no-data") return null;

      const status = String(dayInfo.status).toLowerCase().trim();
      const displayStatus = formatStatus(dayInfo.status);

      if (status === "weeklyoff" || status === "weekly off") {
        return (
          <div className="attendance-status attendance-status-weekend">
            <span className="attendance-status-icon">○</span>
            <span>{displayStatus}</span>
          </div>
        );
      }
      if (status === "holiday") {
        return (
          <div className="attendance-status attendance-status-holiday">
            <span className="attendance-status-icon">•</span>
            <span>{displayStatus}</span>
          </div>
        );
      }
      if (
        status === "present" ||
        status === "presentt" ||
        status === "ontime" ||
        status === "on time"
      ) {
        return (
          <div className="attendance-status attendance-status-present">
            <span className="attendance-status-icon">✓</span>
            <span>{displayStatus}</span>
          </div>
        );
      }
      if (status === "absent" || status === "absentee") {
        return (
          <div className="attendance-status attendance-status-absent">
            <span className="attendance-status-icon">×</span>
            <span>{displayStatus}</span>
          </div>
        );
      }
      if (status === "late") {
        return (
          <div className="attendance-status attendance-status-late">
            <span className="attendance-status-icon">!</span>
            <span>{displayStatus}</span>
          </div>
        );
      }
      if (status === "halfday" || status === "half day") {
        return (
          <div className="attendance-status attendance-status-halfday">
            <span className="attendance-status-icon">½</span>
            <span>{displayStatus}</span>
          </div>
        );
      }
      if (status === "fullday" || status === "full day") {
        return (
          <div className="attendance-status attendance-status-present">
            <span className="attendance-status-icon">✓</span>
            <span>{displayStatus}</span>
          </div>
        );
      }
      if (status === "leave") {
        return (
          <div className="attendance-status attendance-status-leave">
            <span className="attendance-status-icon">L</span>
            <span>{displayStatus}</span>
          </div>
        );
      }
      return (
        <div className="attendance-status">
          <span>{displayStatus}</span>
        </div>
      );
    };

    const tileClassNameFn = ({ date, view }) => {
      if (view !== "month") return "";
      const dayInfo = getDayStatusFn(date);
      const today = isToday(date);
      let classes = "react-calendar__tile";

      if (today) {
        classes += " today-highlight";
        if (dayInfo.status === "holiday") classes += " tile-holiday";
        return classes;
      }

      if (dayInfo.status !== "no-data") {
        if (dayInfo.status === "holiday") {
          classes += " tile-holiday";
        } else {
          switch (dayInfo.status) {
            case "present":
              classes += " tile-present";
              break;
            case "absent":
              classes += " tile-absent";
              break;
            case "late":
              classes += " tile-late";
              break;
            case "halfday":
              classes += " tile-halfday";
              break;
            case "full day":
              classes += " tile-full-day";
              break;
            case "leave":
              classes += " tile-leave";
              break;
            case "weeklyoff":
              classes += " tile-weeklyoff";
              break;
            default:
              break;
          }
        }
      }

      return classes;
    };

    return { tileContent: tileContentFn, tileClassName: tileClassNameFn };
  }, [safeRecords]);

  // ─── Avatar helpers ──────────────────────────────────────────────────
  const getEmployeeAvatarUrl = (record, employees) => {
    if (!employees || !employees.length) return null;
    const employeeId =
      record.employee_id || record.user_id || record.userid || record.id;
    const employee = employees.find((e) => {
      const empId = e.id || e.employee_id || e.user_id;
      return (
        String(empId) === String(employeeId) ||
        String(e.employee_id) === String(employeeId) ||
        String(e.user_id) === String(employeeId)
      );
    });
    if (!employee) {
      const empName = getEmployeeName(record);
      if (empName) {
        const nameMatch = employees.find((e) => {
          const fullName = `${e.first_name || ""} ${e.last_name || ""}`.trim();
          return fullName === empName || e.name === empName;
        });
        if (nameMatch) {
          const avatarValue = nameMatch.avatar || nameMatch.avatar_path;
          return getAvatarUrlFromValue(avatarValue);
        }
      }
      return null;
    }
    const avatarValue =
      employee.avatar ||
      employee.avatar_path ||
      employee.photo ||
      employee.profile_photo;
    return getAvatarUrlFromValue(avatarValue);
  };

  const getAvatarUrlFromValue = (avatarValue) => {
    if (!avatarValue) return null;
    if (typeof avatarValue === "object" && avatarValue.path) {
      const baseUrl = import.meta.env.VITE_API_URL?.replace("/api", "") || "";
      return `${baseUrl}/storage/${avatarValue.path}`;
    }
    if (typeof avatarValue === "string") {
      if (avatarValue.startsWith("/tmp/")) {
        const baseUrl = import.meta.env.VITE_API_URL?.replace("/api", "") || "";
        return `${baseUrl}/storage/temp/${avatarValue.replace("/tmp/", "")}`;
      }
      if (avatarValue.startsWith("data:")) return avatarValue;
      if (avatarValue.startsWith("http")) return avatarValue;
      const baseUrl = import.meta.env.VITE_API_URL?.replace("/api", "") || "";
      if (avatarValue.startsWith("/storage/")) {
        return `${baseUrl}${avatarValue}`;
      }
      if (
        avatarValue.startsWith("avatars/") ||
        avatarValue.startsWith("employees/") ||
        avatarValue.startsWith("photos/")
      ) {
        return `${baseUrl}/storage/${avatarValue}`;
      }
      return `${baseUrl}/storage/${avatarValue}`;
    }
    return null;
  };

  const getInitials = (name) => {
    if (!name) return "?";
    return name
      .split(" ")
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2);
  };

  const getStatusColorClass = (status) => {
    if (!status)
      return "bg-gray-100 dark:bg-gray-700/30 text-gray-600 dark:text-gray-400";
    const s = status.toLowerCase().trim();
    if (
      s === "present" ||
      s === "presentt" ||
      s === "ontime" ||
      s === "on time"
    )
      return "bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-400";
    if (s === "full day" || s === "fullday")
      return "bg-purple-100 dark:bg-purple-900/30 text-purple-600 dark:text-purple-400";
    if (s === "half day" || s === "halfday")
      return "bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400";
    if (s === "late")
      return "bg-yellow-100 dark:bg-yellow-900/30 text-yellow-600 dark:text-yellow-400";
    if (s === "weekly off" || s === "weeklyoff")
      return "bg-pink-100 dark:bg-pink-900/30 text-pink-600 dark:text-pink-400";
    if (s === "holiday")
      return "bg-orange-100 dark:bg-orange-900/30 text-orange-600 dark:text-orange-400";
    if (s === "leave")
      return "bg-orange-100 dark:bg-orange-900/30 text-orange-600 dark:text-orange-400";
    if (s === "absent" || s === "absentee")
      return "bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400";
    return "bg-gray-100 dark:bg-gray-700/30 text-gray-600 dark:text-gray-400";
  };

  const isToday = (date) => {
    const today = new Date();
    return (
      date.getDate() === today.getDate() &&
      date.getMonth() === today.getMonth() &&
      date.getFullYear() === today.getFullYear()
    );
  };

  // ─── Day / month click handlers ──────────────────────────────────────
  const handleDayClick = (date) => {
    const dateStr = formatDateToDDMMYYYY(date);
    const currentMonth = selectedMonth.getMonth();
    const clickedMonth = date.getMonth();

    if (clickedMonth !== currentMonth) {
      setSelectedMonth(date);
      setPendingDate(date);
      setPendingDayModal(true);
      return;
    }

    const dayRecords = safeRecords.filter((r) => {
      const recordDate = r.date || r.log_date || r.attendance_date;
      return (
        recordDate === dateStr || formatDateToDDMMYYYY(recordDate) === dateStr
      );
    });

    if (dayRecords.length === 0) return;

    setDayData(dayRecords);
    setSelectedDate(date);
    setShowDayModal(true);
  };

  const handleMonthClick = () => {
    const year = selectedMonth.getFullYear();
    const month = String(selectedMonth.getMonth() + 1).padStart(2, "0");
    const monthRecords = safeRecords.filter((r) => {
      const dateStr = r.date || r.log_date || r.attendance_date;
      if (!dateStr) return false;

      if (dateStr.includes("/")) {
        const parts = dateStr.split("/");
        if (parts.length === 3) {
          return (
            parts[1] === month && parts[2] === String(year)
          );
        }
      }

      if (dateStr.includes("-")) {
        const parts = dateStr.split("-");
        if (parts.length === 3) {
          return (
            parts[1] === month && parts[0] === String(year)
          );
        }
      }

      const date = new Date(dateStr);
      if (!isNaN(date.getTime())) {
        return (
          date.getMonth() + 1 === parseInt(month) && date.getFullYear() === year
        );
      }
      return false;
    });

    setMonthData(monthRecords);
    setShowMonthModal(true);
  };

  // ─── Employee name / department helpers ──────────────────────────────
  const getEmployeeName = (record) => {
    let name = record.name || record.employee_name || record.employeeName;
    if (!name && record.user) {
      if (record.user.employee) {
        name =
          `${record.user.employee.first_name || ""} ${record.user.employee.last_name || ""}`.trim() ||
          record.user.employee.employee_id;
      }
      if (!name && record.user.username) {
        name = record.user.username;
      }
    }
    return (
      name || `Employee #${record.employee_id || record.user_id || record.id}`
    );
  };

  const filteredMonthData =
    employeeFilter === "all"
      ? monthData
      : monthData.filter((r) => {
          const empId =
            r.employee_id || r.user_id || r.userid || r.id || r.user?.id;
          return String(empId) === String(employeeFilter);
        });

  const getDepartment = (record) => {
    if (record.department) return record.department;
    if (record.user?.department?.name) return record.user.department.name;
    return "-";
  };

  // ─── Stats helpers ───────────────────────────────────────────────────
  const getEmployeeNamesForStats = (records, status) => {
    if (!records || records.length === 0) return [];
    const filteredRecords = records.filter((r) => {
      const recordStatus = getRecordStatus(r);
      if (status === "present") return recordStatus === "Present";
      if (status === "late") return recordStatus === "Late";
      if (status === "absent") return recordStatus === "Absent";
      return false;
    });
    return [...new Set(filteredRecords.map((r) => getEmployeeName(r)))];
  };

  const totalEmployees =
    stats?.totalActiveEmployees || stats?.total_employees || 0;
  const punchOutCount = stats?.punchedOutToday || stats?.punched_out_today || 0;

  const todayStr = formatDateToDDMMYYYY(new Date());
  const todayRecords = safeRecords.filter((r) => {
    const recordDate = r.date || r.log_date || r.attendance_date;
    return (
      recordDate === todayStr || formatDateToDDMMYYYY(recordDate) === todayStr
    );
  });

  const presentEmployeesFromStats =
    stats?.punchedInEmployees?.map((emp) => emp.name) || [];
  const lateEmployeesFromStats =
    stats?.lateEmployees?.map((emp) => emp.name) || [];
  const absentEmployeesFromStats =
    stats?.absentEmployees?.map((emp) => emp.name) || [];

  const presentEmployees =
    presentEmployeesFromStats.length > 0
      ? presentEmployeesFromStats
      : getEmployeeNamesForStats(todayRecords, "present");
  const lateEmployees =
    lateComers?.length > 0
      ? lateComers.map((emp) => emp.name || emp.employee_name || "Unknown")
      : lateEmployeesFromStats.length > 0
        ? lateEmployeesFromStats
        : getEmployeeNamesForStats(todayRecords, "late");
  const absentEmployees =
    absentEmployeesFromStats.length > 0
      ? absentEmployeesFromStats
      : getEmployeeNamesForStats(todayRecords, "absent");

  // ─── Tooltip card ────────────────────────────────────────────────────
  const TooltipCard = ({ title, employees, color, icon }) => {
    const [showAll, setShowAll] = useState(false);
    const displayCount = 5;
    const normalizedEmployees = (employees || []).map((emp) =>
      typeof emp === "string"
        ? emp
        : emp?.name || emp?.employee_name || "Unknown",
    );
    const hasMore = normalizedEmployees.length > displayCount;
    const displayEmployees = showAll
      ? normalizedEmployees
      : normalizedEmployees.slice(0, displayCount);

    if (normalizedEmployees.length === 0) {
      return (
        <div className="mt-2 pt-2 border-t border-gray-200 dark:border-gray-600">
          <p className="text-xs text-gray-400 dark:text-gray-500 italic">
            No {title.toLowerCase()} employees
          </p>
        </div>
      );
    }
    return (
      <div className="mt-2 pt-2 border-t border-gray-200 dark:border-gray-600 max-h-[300px] overflow-y-auto scrollbar-thin">
        <p className="text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1 flex items-center gap-1">
          <i className={`fas ${icon} mr-1`} style={{ color: color }}></i>
          {title} ({normalizedEmployees.length}):
        </p>
        <ul className="space-y-0.5">
          {displayEmployees.map((name, idx) => (
            <li
              key={idx}
              className="text-xs text-gray-700 dark:text-gray-300 flex items-center gap-1"
            >
              <span
                className="w-1 h-1 rounded-full"
                style={{ backgroundColor: color }}
              ></span>
              {name}
            </li>
          ))}
          {hasMore && (
            <li className="mt-1">
              <button
                onClick={() => setShowAll(!showAll)}
                className="text-xs text-blue-500 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 font-medium flex items-center gap-1 transition-colors"
              >
                <i
                  className={`fas ${showAll ? "fa-chevron-up" : "fa-chevron-down"} text-[10px]`}
                ></i>
                {showAll
                  ? "Show less"
                  : `Show ${normalizedEmployees.length - displayCount} more...`}
              </button>
            </li>
          )}
        </ul>
      </div>
    );
  };

  const PunchedInCard = ({ employees }) => {
    const [showTooltip, setShowTooltip] = useState(false);
    const timeoutId = useRef(null);
    const count = employees?.length || 0;
    const onEnter = () => {
      clearTimeout(timeoutId.current);
      setShowTooltip(true);
    };
    const onLeave = () => {
      timeoutId.current = setTimeout(() => setShowTooltip(false), 300);
    };
    useEffect(
      () => () => {
        if (timeoutId.current) clearTimeout(timeoutId.current);
      },
      [],
    );

    return (
      <div className="relative" onMouseEnter={onEnter} onMouseLeave={onLeave}>
        <div className="bg-white dark:bg-gray-800 rounded-xl p-2.5 md:p-3 border border-gray-200 dark:border-gray-700 transition-all hover:-translate-y-0.5 hover:shadow-soft cursor-pointer">
          <div className="w-7 h-7 md:w-8 md:h-8 bg-blue-100 dark:bg-blue-900/30 rounded-lg flex items-center justify-center mb-1">
            <i className="fas fa-fingerprint text-blue-600 dark:text-blue-400 text-xs md:text-sm"></i>
          </div>
          <div className="text-lg md:text-xl font-bold text-blue-600 dark:text-blue-400">
            {count}
          </div>
          <div className="text-[8px] md:text-[10px] text-gray-500 dark:text-gray-400 font-medium leading-tight">
            Punched In
          </div>
        </div>
        {showTooltip && count > 0 && (
          <div className="hidden md:block absolute top-full left-1/2 -translate-x-1/2 mt-2 z-50 w-64 bg-white dark:bg-gray-800 rounded-xl shadow-2xl border border-gray-200 dark:border-gray-700 p-3">
            <TooltipCard
              title="Present"
              employees={employees}
              color="#22c55e"
              icon="fa-check-circle"
            />
          </div>
        )}
        {showTooltip && count > 0 && (
          <div
            className="md:hidden fixed inset-0 z-50 flex items-end justify-center bg-black/40 backdrop-blur-sm"
            onClick={() => setShowTooltip(false)}
          >
            <div
              className="w-full bg-white dark:bg-gray-800 rounded-t-2xl shadow-2xl p-4 max-h-[60vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="w-12 h-1 bg-gray-300 dark:bg-gray-600 rounded-full mx-auto mb-4"></div>
              <TooltipCard
                title="Present"
                employees={employees}
                color="#22c55e"
                icon="fa-check-circle"
              />
              <button
                onClick={() => setShowTooltip(false)}
                className="mt-4 w-full py-2 bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-lg text-sm font-medium"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  const LateCard = ({ employees }) => {
    const [showTooltip, setShowTooltip] = useState(false);
    const timeoutId = useRef(null);
    const count = employees?.length || 0;
    const onEnter = () => {
      clearTimeout(timeoutId.current);
      setShowTooltip(true);
    };
    const onLeave = () => {
      timeoutId.current = setTimeout(() => setShowTooltip(false), 300);
    };
    useEffect(
      () => () => {
        if (timeoutId.current) clearTimeout(timeoutId.current);
      },
      [],
    );

    return (
      <div className="relative" onMouseEnter={onEnter} onMouseLeave={onLeave}>
        <div className="bg-white dark:bg-gray-800 rounded-xl p-2.5 md:p-3 border border-gray-200 dark:border-gray-700 transition-all hover:-translate-y-0.5 hover:shadow-soft cursor-pointer">
          <div className="w-7 h-7 md:w-8 md:h-8 bg-amber-100 dark:bg-amber-900/30 rounded-lg flex items-center justify-center mb-1">
            <i className="fas fa-clock text-amber-600 dark:text-amber-400 text-xs md:text-sm"></i>
          </div>
          <div className="text-lg md:text-xl font-bold text-amber-600 dark:text-amber-400">
            {count}
          </div>
          <div className="text-[8px] md:text-[10px] text-gray-500 dark:text-gray-400 font-medium leading-tight">
            Late
          </div>
        </div>
        {showTooltip && count > 0 && (
          <div className="hidden md:block absolute top-full left-1/2 -translate-x-1/2 mt-2 z-50 w-64 bg-white dark:bg-gray-800 rounded-xl shadow-2xl border border-gray-200 dark:border-gray-700 p-3">
            <TooltipCard
              title="Late"
              employees={employees}
              color="#eab308"
              icon="fa-clock"
            />
          </div>
        )}
        {showTooltip && count > 0 && (
          <div
            className="md:hidden fixed inset-0 z-50 flex items-end justify-center bg-black/40 backdrop-blur-sm"
            onClick={() => setShowTooltip(false)}
          >
            <div
              className="w-full bg-white dark:bg-gray-800 rounded-t-2xl shadow-2xl p-4 max-h-[60vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="w-12 h-1 bg-gray-300 dark:bg-gray-600 rounded-full mx-auto mb-4"></div>
              <TooltipCard
                title="Late"
                employees={employees}
                color="#eab308"
                icon="fa-clock"
              />
              <button
                onClick={() => setShowTooltip(false)}
                className="mt-4 w-full py-2 bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-lg text-sm font-medium"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  const AbsentCard = ({ employees }) => {
    const [showTooltip, setShowTooltip] = useState(false);
    const timeoutId = useRef(null);
    const count = employees?.length || 0;
    const onEnter = () => {
      clearTimeout(timeoutId.current);
      setShowTooltip(true);
    };
    const onLeave = () => {
      timeoutId.current = setTimeout(() => setShowTooltip(false), 300);
    };
    useEffect(
      () => () => {
        if (timeoutId.current) clearTimeout(timeoutId.current);
      },
      [],
    );

    return (
      <div className="relative" onMouseEnter={onEnter} onMouseLeave={onLeave}>
        <div className="bg-white dark:bg-gray-800 rounded-xl p-2.5 md:p-3 border border-gray-200 dark:border-gray-700 transition-all hover:-translate-y-0.5 hover:shadow-soft cursor-pointer">
          <div className="w-7 h-7 md:w-8 md:h-8 bg-red-100 dark:bg-red-900/30 rounded-lg flex items-center justify-center mb-1">
            <i className="fas fa-user-slash text-red-600 dark:text-red-400 text-xs md:text-sm"></i>
          </div>
          <div className="text-lg md:text-xl font-bold text-red-600 dark:text-red-400">
            {count}
          </div>
          <div className="text-[8px] md:text-[10px] text-gray-500 dark:text-gray-400 font-medium leading-tight">
            Absent
          </div>
        </div>
        {showTooltip && count > 0 && (
          <div className="hidden md:block absolute top-full left-1/2 -translate-x-1/2 mt-2 z-50 w-64 bg-white dark:bg-gray-800 rounded-xl shadow-2xl border border-gray-200 dark:border-gray-700 p-3">
            <TooltipCard
              title="Absent"
              employees={employees}
              color="#ef4444"
              icon="fa-user-slash"
            />
          </div>
        )}
        {showTooltip && count > 0 && (
          <div
            className="md:hidden fixed inset-0 z-50 flex items-end justify-center bg-black/40 backdrop-blur-sm"
            onClick={() => setShowTooltip(false)}
          >
            <div
              className="w-full bg-white dark:bg-gray-800 rounded-t-2xl shadow-2xl p-4 max-h-[60vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="w-12 h-1 bg-gray-300 dark:bg-gray-600 rounded-full mx-auto mb-4"></div>
              <TooltipCard
                title="Absent"
                employees={employees}
                color="#ef4444"
                icon="fa-user-slash"
              />
              <button
                onClick={() => setShowTooltip(false)}
                className="mt-4 w-full py-2 bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-lg text-sm font-medium"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  // ─── Month navigation ────────────────────────────────────────────────
  const goToPrevMonth = () => {
    const d = new Date(selectedMonth);
    d.setMonth(d.getMonth() - 1);
    setSelectedMonth(d);
  };
  const goToNextMonth = () => {
    const d = new Date(selectedMonth);
    d.setMonth(d.getMonth() + 1);
    setSelectedMonth(d);
  };
  const goToToday = () => {
    const t = new Date();
    setSelectedMonth(t);
    setSelectedDate(t);
  };

  // ─── Render ──────────────────────────────────────────────────────────
  return (
    <div className="w-full overflow-x-hidden px-3 py-3 md:px-4 md:py-4">
      {/* Header */}
      <div className="flex flex-wrap justify-between items-center mb-3 md:mb-4 gap-2">
        <h2 className="text-base md:text-lg font-bold bg-gradient-to-r from-gray-800 to-green-600 dark:from-gray-200 dark:to-green-400 bg-clip-text text-transparent flex items-center gap-2">
          <i className="fas fa-calendar-alt text-green-500 text-sm"></i>
          Attendance
          <span className="text-[9px] md:text-xs bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-400 px-2 py-0.5 rounded-full">
            {selectedMonth.toLocaleString("default", {
              month: "short",
              year: "numeric",
            })}
          </span>
        </h2>
        <button
          onClick={openManualModal}
          className="px-3 py-1.5 md:px-4 md:py-2 bg-green-500 text-white rounded-lg hover:bg-green-600 transition-colors flex items-center gap-1.5 text-xs md:text-sm font-medium shadow-sm hover:shadow-md"
        >
          <FilePlus size={16} /> Add Attendance
        </button>
      </div>

      {/* Stats */}
      <div className="stats-grid grid grid-cols-3 sm:grid-cols-5 gap-2 md:gap-3 mb-3 md:mb-4">
        <div className="bg-white dark:bg-gray-800 rounded-xl p-2 md:p-3 border border-gray-200 dark:border-gray-700">
          <div className="w-6 h-6 md:w-8 md:h-8 bg-green-100 dark:bg-green-900/30 rounded-lg flex items-center justify-center mb-0.5 md:mb-1">
            <i className="fas fa-users text-green-600 dark:text-green-400 text-[10px] md:text-sm"></i>
          </div>
          <div className="text-base md:text-lg font-bold text-green-600 dark:text-green-400">
            {totalEmployees}
          </div>
          <div className="text-[7px] md:text-[9px] text-gray-500 dark:text-gray-400 font-medium leading-tight">
            Total
          </div>
        </div>

        <PunchedInCard employees={presentEmployees} />
        <LateCard employees={lateEmployees} />
        <AbsentCard employees={absentEmployees} />

        <div className="bg-white dark:bg-gray-800 rounded-xl p-2 md:p-3 border border-gray-200 dark:border-gray-700">
          <div className="w-6 h-6 md:w-8 md:h-8 bg-purple-100 dark:bg-purple-900/30 rounded-lg flex items-center justify-center mb-0.5 md:mb-1">
            <i className="fas fa-sign-out-alt text-purple-600 dark:text-purple-400 text-[10px] md:text-sm"></i>
          </div>
          <div className="text-base md:text-lg font-bold text-purple-600 dark:text-purple-400">
            {punchOutCount}
          </div>
          <div className="text-[7px] md:text-[9px] text-gray-500 dark:text-gray-400 font-medium leading-tight">
            Punched Out
          </div>
        </div>
      </div>

      {/* Calendar */}
      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200 dark:border-gray-700">
          <button
            onClick={goToPrevMonth}
            className="p-1.5 hover:bg-gray-100 dark:hover:bg-gray-700 rounded transition-colors"
          >
            <svg
              className="w-4 h-4 text-gray-600 dark:text-gray-400"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M15 19l-7-7 7-7"
              />
            </svg>
          </button>
          <span className="text-sm font-semibold text-gray-800 dark:text-gray-200">
            {selectedMonth.toLocaleString("default", {
              month: "long",
              year: "numeric",
            })}
          </span>
          <button
            onClick={goToNextMonth}
            className="p-1.5 hover:bg-gray-100 dark:hover:bg-gray-700 rounded transition-colors"
          >
            <svg
              className="w-4 h-4 text-gray-600 dark:text-gray-400"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M9 5l7 7-7 7"
              />
            </svg>
          </button>
        </div>

        {loading && safeRecords.length === 0 ? (
          <div className="p-8 text-center">
            <i className="fas fa-spinner fa-spin text-2xl text-green-500 mb-2"></i>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Loading...
            </p>
          </div>
        ) : (
          <div className="p-2">
            <style>
              {`
    .attendance-calendar.react-calendar {
      width: 100% !important;
      max-width: none !important;
      border: none !important;
      background: transparent !important;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif !important;
    }
    .attendance-calendar .react-calendar__navigation { display: none !important; }
    .attendance-calendar .react-calendar__month-view__weekdays {
      display: grid !important;
      grid-template-columns: repeat(7, 1fr) !important;
      padding: 0 8px !important;
      margin: 0 !important;
      border-bottom: 1px solid #f1f1f1 !important;
      color: #777 !important;
      background: transparent !important;
      font-size: 10px !important;
      font-weight: 600 !important;
      text-transform: none !important;
      letter-spacing: 0 !important;
    }
    .attendance-calendar .react-calendar__month-view__weekdays__weekday {
      padding: 12px 4px !important;
      text-align: center !important;
    }
    .attendance-calendar .react-calendar__month-view__weekdays abbr {
      text-decoration: none !important;
      color: #777 !important;
      font-size: 10px !important;
    }
    .attendance-calendar .react-calendar__month-view__days {
      display: grid !important;
      grid-template-columns: repeat(7, 1fr) !important;
      padding: 0 8px !important;
      background: white !important;
    }
    .dark .attendance-calendar .react-calendar__month-view__days { background: #1f2937 !important; }
    .attendance-calendar .react-calendar__tile {
      position: relative !important;
      min-height: 92px !important;
      max-height: none !important;
      padding: 8px 7px !important;
      border: none !important;
      border-bottom: 1px solid #f4f4f4 !important;
      border-radius: 0 !important;
      background: transparent !important;
      text-align: left !important;
      vertical-align: top !important;
      cursor: pointer !important;
      transition: background 0.15s ease, box-shadow 0.15s ease !important;
    }
    .dark .attendance-calendar .react-calendar__tile {
      border-bottom-color: #374151 !important;
      background: transparent !important;
    }
    .attendance-calendar .react-calendar__tile:hover { background: #fafafa !important; }
    .dark .attendance-calendar .react-calendar__tile:hover { background: #273244 !important; }
    .attendance-calendar .react-calendar__tile--active { background: transparent !important; color: inherit !important; }
    .attendance-calendar .react-calendar__tile--active:hover { background: #fafafa !important; }
    .attendance-calendar .react-calendar__tile abbr {
      display: block !important;
      width: 22px !important;
      height: 22px !important;
      line-height: 22px !important;
      margin-bottom: 5px !important;
      color: #777 !important;
      font-size: 10px !important;
      font-weight: 500 !important;
      text-align: center !important;
      text-decoration: none !important;
    }
    .dark .attendance-calendar .react-calendar__tile abbr { color: #d1d5db !important; }
    .attendance-calendar .today-highlight { background: transparent !important; }
    .attendance-calendar .today-highlight abbr {
      background: #6b4385 !important;
      color: white !important;
      border-radius: 50% !important;
      font-weight: 700 !important;
    }
    .attendance-calendar .react-calendar__month-view__days__day--neighboringMonth { opacity: 0.35 !important; }
    .attendance-status {
      display: flex !important;
      align-items: center !important;
      gap: 4px !important;
      margin-top: 2px !important;
      white-space: nowrap !important;
      overflow: hidden !important;
      font-size: 8px !important;
      line-height: 12px !important;
      font-weight: 500 !important;
    }
    .attendance-status-icon {
      width: 11px !important;
      height: 11px !important;
      flex-shrink: 0 !important;
      display: flex !important;
      align-items: center !important;
      justify-content: center !important;
      border-radius: 50% !important;
      font-size: 7px !important;
      font-weight: 700 !important;
    }
    .attendance-status-present { color: #62a982 !important; }
    .attendance-status-present .attendance-status-icon { background: #dff2e7 !important; color: #4d996e !important; }
    .attendance-status-absent { color: #d96b73 !important; }
    .attendance-status-absent .attendance-status-icon { background: #fde3e5 !important; color: #e15b65 !important; }
    .attendance-status-late { color: #d89b43 !important; }
    .attendance-status-late .attendance-status-icon { background: #fff0d6 !important; color: #d98b24 !important; }
    .attendance-status-halfday { color: #6f8fc4 !important; }
    .attendance-status-halfday .attendance-status-icon { background: #e5edfa !important; color: #5c7fb7 !important; }
    .attendance-status-leave { color: #bd6b9a !important; }
    .attendance-status-leave .attendance-status-icon { background: #f8e4ef !important; color: #b85f92 !important; }
    .attendance-calendar .react-calendar__tile .attendance-status-holiday,
    .attendance-calendar .react-calendar__tile .attendance-status-holiday span { color: #e58a72 !important; }
    .attendance-calendar .react-calendar__tile .attendance-status-holiday .attendance-status-icon { background: #fff0eb !important; color: #e58a72 !important; }
    .attendance-calendar .react-calendar__tile .attendance-status-weekend,
    .attendance-calendar .react-calendar__tile .attendance-status-weekend span { color: #e58a72 !important; }
    .attendance-calendar .react-calendar__tile .attendance-status-weekend .attendance-status-icon { background: #fff0eb !important; color: #e58a72 !important; }
    .attendance-calendar .tile-present,
    .attendance-calendar .tile-absent,
    .attendance-calendar .tile-late,
    .attendance-calendar .tile-mixed,
    .attendance-calendar .tile-halfday,
    .attendance-calendar .tile-full-day,
    .attendance-calendar .tile-leave,
    .attendance-calendar .tile-weeklyoff {
      background: transparent !important;
      color: inherit !important;
    }
    .attendance-calendar .react-calendar__tile.tile-holiday {
      background: #fff4ed !important;
      color: #d97757 !important;
      box-shadow: inset 0 0 0 1px #f6cfc0 !important;
      border-radius: 6px !important;
    }
    .attendance-calendar .react-calendar__tile.tile-holiday abbr { color: #d97757 !important; font-weight: 700 !important; }
    .attendance-calendar .react-calendar__tile.tile-holiday .attendance-status-holiday { color: #d97757 !important; }
    .attendance-calendar .react-calendar__tile.tile-holiday .attendance-status-holiday .attendance-status-icon { background: #ffe1d5 !important; color: #d97757 !important; }
    .attendance-calendar .react-calendar__tile.tile-holiday:hover { background: #ffebe2 !important; }
    .attendance-calendar .react-calendar__tile.today-highlight.tile-holiday {
      background: #fff4ed !important;
      box-shadow: inset 0 0 0 2px #e9a98f !important;
    }
    .attendance-calendar .react-calendar__tile.today-highlight.tile-holiday abbr {
      background: #d97757 !important;
      color: white !important;
    }
    @media (max-width: 768px) {
      .attendance-calendar .react-calendar__tile { min-height: 72px !important; padding: 6px 4px !important; }
      .attendance-calendar .react-calendar__tile abbr { font-size: 9px !important; width: 20px !important; height: 20px !important; line-height: 20px !important; }
      .attendance-status { font-size: 7px !important; }
    }
    @media (max-width: 500px) {
      .attendance-calendar .react-calendar__tile { min-height: 58px !important; padding: 4px 2px !important; }
      .attendance-status { font-size: 6px !important; gap: 2px !important; }
      .attendance-status-icon { width: 9px !important; height: 9px !important; font-size: 6px !important; }
    }
  `}
            </style>
            <Calendar
              className="attendance-calendar"
              key={safeRecords.length}
              ref={calendarRef}
              value={null}
              activeStartDate={selectedMonth}
              onActiveStartDateChange={({ activeStartDate }) => {
                setSelectedMonth(activeStartDate);
              }}
              tileContent={tileContent}
              tileClassName={tileClassName}
              onClickDay={handleDayClick}
              maxDetail="month"
              minDetail="month"
              formatDay={(locale, date) => date.getDate()}
              navigationLabel={null}
              prevLabel={null}
              nextLabel={null}
              prev2Label={null}
              next2Label={null}
              showNavigation={false}
            />
          </div>
        )}
      </div>

      {/* Tips */}
      <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-2">
        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-2.5">
          <h4 className="text-[10px] font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
            <i className="fas fa-info-circle text-blue-500 mr-1"></i> Tips
          </h4>
          <ul className="text-[8px] md:text-[9px] text-gray-600 dark:text-gray-400 space-y-0.5">
            <li>• Hover stats cards to see employee names</li>
            <li>• Click a day to view attendance details</li>
            <li>
              • Absent / Weekly Off / Holiday rows can be edited (to add
              attendance) but not deleted
            </li>
          </ul>
        </div>
      </div>

      {/* ─── Day Modal ────────────────────────────────────────────────── */}
      {showDayModal && (
        <div
          className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          onClick={() => setShowDayModal(false)}
        >
          <div
            className="bg-white dark:bg-gray-800 rounded-xl max-w-4xl w-full max-h-[90vh] overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center p-4 border-b border-gray-200 dark:border-gray-700">
              <h3 className="text-base font-bold text-gray-800 dark:text-gray-200">
                <i className="fas fa-calendar-day text-green-500 mr-2"></i>
                {selectedDate.toLocaleDateString("en-US", {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })}
              </h3>
              <button
                onClick={() => setShowDayModal(false)}
                className="p-1.5 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
              >
                <i className="fas fa-times text-gray-500 text-sm"></i>
              </button>
            </div>

            <div className="p-4 overflow-y-auto max-h-[70vh]">
              {(() => {
                const presentRecords = dayData.filter((r) =>
                  isPresentStatus(getRecordStatus(r)),
                );
                const otherRecords = dayData.filter(
                  (r) => !isPresentStatus(getRecordStatus(r)),
                );

                return (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Present */}
                    <div>
                      <div className="flex items-center gap-2 mb-3">
                        <div className="w-1 h-5 bg-green-500 rounded-full"></div>
                        <h4 className="text-sm font-semibold text-gray-700 dark:text-gray-300">
                          Present / Full Day / Half Day
                        </h4>
                        <span className="text-xs text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-700 px-2 py-0.5 rounded-full">
                          {presentRecords.length}
                        </span>
                      </div>
                      <div className="space-y-2">
                        {presentRecords.length > 0 ? (
                          presentRecords.map((record, idx) => {
                            const status = getRecordStatus(record);
                            const statusColorClass =
                              getStatusColorClass(status);
                            const employeeName = getEmployeeName(record);
                            const avatarUrl = getEmployeeAvatarUrl(
                              record,
                              employees,
                            );
                            const initials = getInitials(employeeName);
                            const deletable = isDeletableRecord(record);

                            return (
                              <div
                                key={`present-${idx}`}
                                className="bg-green-50 dark:bg-green-900/10 rounded-lg p-3 border border-green-200 dark:border-green-800/30 hover:shadow-md transition-shadow"
                              >
                                <div className="flex justify-between items-start">
                                  <div className="flex items-center gap-2">
                                    {avatarUrl ? (
                                      <img
                                        src={avatarUrl}
                                        alt={employeeName}
                                        className="w-8 h-8 rounded-full object-cover border border-gray-200 dark:border-gray-600 flex-shrink-0"
                                        onError={(e) => {
                                          e.target.style.display = "none";
                                          const fallback =
                                            e.target.parentElement.querySelector(
                                              `.avatar-fallback-present-${idx}`,
                                            );
                                          if (fallback)
                                            fallback.style.display = "flex";
                                        }}
                                      />
                                    ) : null}
                                    <div
                                      className={`w-8 h-8 rounded-full bg-green-100 dark:bg-green-900/30 flex items-center justify-center text-xs font-bold text-green-600 dark:text-green-400 flex-shrink-0 avatar-fallback-present-${idx}`}
                                      style={{
                                        display: avatarUrl ? "none" : "flex",
                                      }}
                                    >
                                      {initials}
                                    </div>
                                    <div>
                                      <p className="font-semibold text-sm text-gray-800 dark:text-gray-200">
                                        {employeeName}
                                      </p>
                                      <p className="text-xs text-gray-500 dark:text-gray-400">
                                        {getDepartment(record)}
                                      </p>
                                    </div>
                                  </div>
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-xs font-medium ${statusColorClass}`}
                                  >
                                    {status}
                                  </span>
                                </div>
                                <div className="grid grid-cols-3 gap-2 mt-2 text-xs">
                                  <div>
                                    <span className="text-gray-500 dark:text-gray-400">
                                      In
                                    </span>
                                    <p className="font-semibold text-gray-700 dark:text-gray-300">
                                      {record.punch_in ||
                                        record.punchIn ||
                                        "--"}
                                    </p>
                                  </div>
                                  <div>
                                    <span className="text-gray-500 dark:text-gray-400">
                                      Out
                                    </span>
                                    <p className="font-semibold text-gray-700 dark:text-gray-300">
                                      {record.punch_out ||
                                        record.punchOut ||
                                        "--"}
                                    </p>
                                  </div>
                                  <div>
                                    <span className="text-gray-500 dark:text-gray-400">
                                      Hrs
                                    </span>
                                    <p className="font-semibold text-gray-700 dark:text-gray-300">
                                      {record.worked_hours ||
                                        record.working_hours ||
                                        record.workingHours ||
                                        "--"}
                                    </p>
                                  </div>
                                </div>
                                <div className="flex justify-end gap-2 mt-2 pt-2 border-t border-gray-200/50 dark:border-gray-600/50">
                                  <button
                                    onClick={() =>
                                      openEditAttendanceModal(record)
                                    }
                                    disabled={editFetching}
                                    className="p-1 rounded hover:bg-blue-100 dark:hover:bg-blue-900/30 text-blue-500 transition-colors disabled:opacity-40"
                                    title="Edit"
                                  >
                                    <FileEdit size={13} />
                                  </button>
                                  {deletable && (
                                    <button
                                      onClick={() => openDeleteModal(record)}
                                      className="p-1 rounded hover:bg-red-100 dark:hover:bg-red-900/30 text-red-500 transition-colors"
                                      title="Delete"
                                    >
                                      <Trash size={13} />
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })
                        ) : (
                          <div className="text-center py-6 text-gray-400 dark:text-gray-500 text-sm">
                            <i className="fas fa-check-circle text-green-300 dark:text-green-700 text-2xl block mb-2"></i>
                            No present records
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Absent / Other */}
                    <div>
                      <div className="flex items-center gap-2 mb-3">
                        <div className="w-1 h-5 bg-red-500 rounded-full"></div>
                        <h4 className="text-sm font-semibold text-gray-700 dark:text-gray-300">
                          Absent / Other
                        </h4>
                        <span className="text-xs text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-700 px-2 py-0.5 rounded-full">
                          {otherRecords.length}
                        </span>
                      </div>
                      <div className="space-y-2">
                        {otherRecords.length > 0 ? (
                          otherRecords.map((record, idx) => {
                            const status = getRecordStatus(record);
                            const statusColorClass =
                              getStatusColorClass(status);
                            const employeeName = getEmployeeName(record);
                            const avatarUrl = getEmployeeAvatarUrl(
                              record,
                              employees,
                            );
                            const initials = getInitials(employeeName);

                            return (
                              <div
                                key={`other-${idx}`}
                                className="bg-red-50 dark:bg-red-900/10 rounded-lg p-3 border border-red-200 dark:border-red-800/30 hover:shadow-md transition-shadow"
                              >
                                <div className="flex justify-between items-start">
                                  <div className="flex items-center gap-2">
                                    {avatarUrl ? (
                                      <img
                                        src={avatarUrl}
                                        alt={employeeName}
                                        className="w-8 h-8 rounded-full object-cover border border-gray-200 dark:border-gray-600 flex-shrink-0"
                                        onError={(e) => {
                                          e.target.style.display = "none";
                                          const fallback =
                                            e.target.parentElement.querySelector(
                                              `.avatar-fallback-other-${idx}`,
                                            );
                                          if (fallback)
                                            fallback.style.display = "flex";
                                        }}
                                      />
                                    ) : null}
                                    <div
                                      className={`w-8 h-8 rounded-full bg-red-100 dark:bg-red-900/30 flex items-center justify-center text-xs font-bold text-red-600 dark:text-red-400 flex-shrink-0 avatar-fallback-other-${idx}`}
                                      style={{
                                        display: avatarUrl ? "none" : "flex",
                                      }}
                                    >
                                      {initials}
                                    </div>
                                    <div>
                                      <p className="font-semibold text-sm text-gray-800 dark:text-gray-200">
                                        {employeeName}
                                      </p>
                                      <p className="text-xs text-gray-500 dark:text-gray-400">
                                        {getDepartment(record)}
                                      </p>
                                    </div>
                                  </div>
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-xs font-medium ${statusColorClass}`}
                                  >
                                    {status}
                                  </span>
                                </div>
                                <div className="grid grid-cols-3 gap-2 mt-2 text-xs">
                                  <div>
                                    <span className="text-gray-500 dark:text-gray-400">
                                      In
                                    </span>
                                    <p className="font-semibold text-gray-700 dark:text-gray-300">
                                      {record.punch_in ||
                                        record.punchIn ||
                                        "--"}
                                    </p>
                                  </div>
                                  <div>
                                    <span className="text-gray-500 dark:text-gray-400">
                                      Out
                                    </span>
                                    <p className="font-semibold text-gray-700 dark:text-gray-300">
                                      {record.punch_out ||
                                        record.punchOut ||
                                        "--"}
                                    </p>
                                  </div>
                                  <div>
                                    <span className="text-gray-500 dark:text-gray-400">
                                      Hrs
                                    </span>
                                    <p className="font-semibold text-gray-700 dark:text-gray-300">
                                      {record.worked_hours ||
                                        record.working_hours ||
                                        record.workingHours ||
                                        "--"}
                                    </p>
                                  </div>
                                </div>
                                                                <div className="flex justify-end gap-2 mt-2 pt-2 border-t border-gray-200/50 dark:border-gray-600/50">
                                  <button
                                    onClick={() => openAddForEmployee(record)}
                                    className="px-3 py-1.5 bg-green-500 text-white rounded-lg text-xs font-medium hover:bg-green-600 transition-colors flex items-center gap-1"
                                    title="Add Attendance"
                                  >
                                    <FilePlus size={13} /> Add
                                  </button>
                                </div>
                              </div>
                            );
                          })
                        ) : (
                          <div className="text-center py-6 text-gray-400 dark:text-gray-500 text-sm">
                            <i className="fas fa-check-circle text-green-300 dark:text-green-700 text-2xl block mb-2"></i>
                            No other records
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })()}

              <div className="mt-4 text-center text-xs text-gray-500 dark:text-gray-400 border-t border-gray-200 dark:border-gray-700 pt-3">
                Total: {dayData.length} employees
              </div>
            </div>

            <div className="p-4 border-t border-gray-200 dark:border-gray-700 flex justify-end">
              <button
                onClick={() => setShowDayModal(false)}
                className="px-4 py-2 bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-lg text-sm hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── Month Modal ──────────────────────────────────────────────── */}
      {showMonthModal && (
        <div
          className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          onClick={() => setShowMonthModal(false)}
        >
          <div
            className="bg-white dark:bg-gray-800 rounded-xl max-w-5xl w-full max-h-[90vh] overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center p-3 border-b border-gray-200 dark:border-gray-700">
              <h3 className="text-base font-bold text-gray-800 dark:text-gray-200">
                <i className="fas fa-calendar-alt text-green-500 mr-2"></i>
                {selectedMonth.toLocaleString("default", {
                  month: "long",
                  year: "numeric",
                })}{" "}
                - Records
              </h3>
              <button
                onClick={() => setShowMonthModal(false)}
                className="p-1.5 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
              >
                <i className="fas fa-times text-gray-500 text-sm"></i>
              </button>
            </div>
            <div className="p-3 overflow-y-auto max-h-[70vh]">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <label className="text-xs font-medium text-gray-700 dark:text-gray-300">
                  <i className="fas fa-filter text-green-500 mr-1"></i> Filter:
                </label>
                <select
                  value={employeeFilter}
                  onChange={(e) => setEmployeeFilter(e.target.value)}
                  className="px-2 py-1 bg-gray-50 dark:bg-gray-700 border border-gray-200 dark:border-gray-600 rounded-lg text-xs text-gray-700 dark:text-gray-300 focus:outline-none focus:border-green-500"
                >
                  <option value="all">All Employees</option>
                  {uniqueEmployees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name}
                    </option>
                  ))}
                </select>
                <span className="text-[10px] text-gray-500 dark:text-gray-400">
                  {filteredMonthData.length} records
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="bg-gray-50 dark:bg-gray-700/50 border-b border-gray-200 dark:border-gray-700">
                      <th className="px-2 py-1.5 text-left text-[9px] font-semibold text-gray-500 dark:text-gray-400">
                        #
                      </th>
                      <th className="px-2 py-1.5 text-left text-[9px] font-semibold text-gray-500 dark:text-gray-400">
                        Date
                      </th>
                      <th className="px-2 py-1.5 text-left text-[9px] font-semibold text-gray-500 dark:text-gray-400">
                        Employee
                      </th>
                      <th className="px-2 py-1.5 text-left text-[9px] font-semibold text-gray-500 dark:text-gray-400">
                        Dept
                      </th>
                      <th className="px-2 py-1.5 text-left text-[9px] font-semibold text-gray-500 dark:text-gray-400">
                        In
                      </th>
                      <th className="px-2 py-1.5 text-left text-[9px] font-semibold text-gray-500 dark:text-gray-400">
                        Out
                      </th>
                      <th className="px-2 py-1.5 text-left text-[9px] font-semibold text-gray-500 dark:text-gray-400">
                        Hrs
                      </th>
                      <th className="px-2 py-1.5 text-left text-[9px] font-semibold text-gray-500 dark:text-gray-400">
                        Status
                      </th>
                      <th className="px-2 py-1.5 text-center text-[9px] font-semibold text-gray-500 dark:text-gray-400">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredMonthData.length > 0 ? (
                      filteredMonthData.map((record, idx) => {
                        const status = getRecordStatus(record);
                        const statusColorClass = getStatusColorClass(status);
                        const deletable = isDeletableRecord(record);

                        return (
                          <tr
                            key={idx}
                            className="border-b border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors"
                          >
                            <td className="px-2 py-1.5 text-[9px] text-gray-600 dark:text-gray-400">
                              {idx + 1}
                            </td>
                            <td className="px-2 py-1.5 text-[9px] text-gray-600 dark:text-gray-400">
                              {record.date ||
                                record.log_date ||
                                record.attendance_date ||
                                "-"}
                            </td>
                            <td className="px-2 py-1.5">
                              <div className="flex items-center gap-1.5">
                                {(() => {
                                  const empName = getEmployeeName(record);
                                  const avatarUrl = getEmployeeAvatarUrl(
                                    record,
                                    employees,
                                  );
                                  const initials = getInitials(empName);
                                  const avatarIdx = `month-${idx}`;

                                  return (
                                    <>
                                      {avatarUrl ? (
                                        <img
                                          src={avatarUrl}
                                          alt={empName}
                                          className="w-5 h-5 rounded-full object-cover border border-gray-200 dark:border-gray-600 flex-shrink-0"
                                          onError={(e) => {
                                            e.target.style.display = "none";
                                            const fallback =
                                              e.target.parentElement.querySelector(
                                                `.avatar-fallback-${avatarIdx}`,
                                              );
                                            if (fallback)
                                              fallback.style.display = "flex";
                                          }}
                                        />
                                      ) : null}
                                      <div
                                        className={`w-5 h-5 rounded-full bg-indigo-100 dark:bg-indigo-900/30 flex items-center justify-center text-[8px] font-bold text-indigo-600 dark:text-indigo-400 flex-shrink-0 avatar-fallback-${avatarIdx}`}
                                        style={{
                                          display: avatarUrl ? "none" : "flex",
                                        }}
                                      >
                                        {initials}
                                      </div>
                                      <span className="text-[9px] font-semibold text-gray-800 dark:text-gray-200 truncate max-w-[80px]">
                                        {empName}
                                      </span>
                                    </>
                                  );
                                })()}
                              </div>
                            </td>
                            <td className="px-2 py-1.5 text-[9px] text-gray-600 dark:text-gray-400 truncate max-w-[60px]">
                              {getDepartment(record)}
                            </td>
                            <td className="px-2 py-1.5 text-[9px] font-medium text-gray-700 dark:text-gray-300">
                              {record.punch_in || record.punchIn || "--"}
                            </td>
                            <td className="px-2 py-1.5 text-[9px] font-medium text-gray-700 dark:text-gray-300">
                              {record.punch_out || record.punchOut || "--"}
                            </td>
                            <td className="px-2 py-1.5 text-[9px] text-gray-600 dark:text-gray-400">
                              {record.worked_hours ||
                                record.working_hours ||
                                record.workingHours ||
                                "--"}
                            </td>
                            <td className="px-2 py-1.5">
                              <span
                                className={`px-1.5 py-0.5 rounded-full text-[8px] font-medium ${statusColorClass}`}
                              >
                                {status}
                              </span>
                            </td>
                            <td className="px-2 py-1.5">
                                                            <div className="flex items-center justify-center gap-1">
                                {deletable ? (
                                  <>
                                    <button
                                      onClick={() => openEditAttendanceModal(record)}
                                      className="p-1 rounded hover:bg-blue-100 dark:hover:bg-blue-900/30 text-blue-500 transition-colors"
                                      title="Edit"
                                    >
                                      <FileEdit size={12} />
                                    </button>
                                    <button
                                      onClick={() => openDeleteModal(record)}
                                      className="p-1 rounded hover:bg-red-100 dark:hover:bg-red-900/30 text-red-500 transition-colors"
                                      title="Delete"
                                    >
                                      <Trash size={12} />
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    onClick={() => openAddForEmployee(record)}
                                    className="px-2 py-1 bg-green-500 text-white rounded text-[10px] font-medium hover:bg-green-600 transition-colors flex items-center gap-1"
                                    title="Add Attendance"
                                  >
                                    <FilePlus size={10} /> Add
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    ) : (
                      <tr>
                        <td
                          colSpan="9"
                          className="px-3 py-4 text-center text-gray-500 dark:text-gray-400 text-xs"
                        >
                          No records found
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="p-3 border-t border-gray-200 dark:border-gray-700 flex justify-between items-center">
              <div className="text-[10px] text-gray-500 dark:text-gray-400">
                <i className="fas fa-info-circle mr-0.5"></i>
                {filteredMonthData.length} records •{" "}
                {
                  new Set(
                    filteredMonthData.map(
                      (r) => r.employee_id || r.user_id || r.id,
                    ),
                  ).size
                }{" "}
                employees
              </div>
              <button
                onClick={() => setShowMonthModal(false)}
                className="px-3 py-1.5 bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-lg text-xs hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── Manual Add / Edit Modal ─────────────────────────────────── */}
      <ManualAttendanceModal
        isOpen={showManualModal || showEditModal}
        onClose={() => {
          setShowManualModal(false);
          setShowEditModal(false);
          setSelectedRecord(null);
          setManualPrefill(null); 
        }}
        onSubmit={showEditModal ? handleEditSubmit : handleManualSubmit}
        submitting={showEditModal ? editSubmitting : manualSubmitting}
        employeeOptions={employeeOptions}
        initialData={
          showEditModal && selectedRecord
            ? {
                ...selectedRecord,
                employee_id: findEmployeeOption(selectedRecord, employeeOptions)?.id ?? "",
                user_id:
                  selectedRecord.user_id ??
                  selectedRecord.userid ??
                  selectedRecord.user?.id ??
                  null,
                date: selectedRecord.date
                  ? formatDateForInput(selectedRecord.date)
                  : new Date().toISOString().split("T")[0],
                punch_in:
                  selectedRecord.punch_in && selectedRecord.punch_in !== "--"
                    ? selectedRecord.punch_in
                    : "",
                punch_out:
                  selectedRecord.punch_out && selectedRecord.punch_out !== "--"
                    ? selectedRecord.punch_out
                    : "",
                location: selectedRecord.location || null,
                timezone: selectedRecord.timezone || null,
                project_times: selectedRecord.project_times || [],
              }
            : manualPrefill
        }
      />

      {/* Edit fetch loading overlay */}
      {editFetching && (
        <div className="fixed inset-0 bg-black/30 backdrop-blur-sm z-[65] flex items-center justify-center">
          <div className="bg-white dark:bg-gray-800 rounded-xl p-6 shadow-2xl flex items-center gap-3">
            <i className="fas fa-spinner fa-spin text-green-500 text-xl"></i>
            <span className="text-sm text-gray-700 dark:text-gray-300">
              Loading attendance details…
            </span>
          </div>
        </div>
      )}

      {/* ─── Delete Confirm ─────────────────────────────────────────── */}
      {showDeleteModal && selectedRecord && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[60] flex items-center justify-center p-4"
          onClick={() => setShowDeleteModal(false)}
        >
          <div
            className="bg-white dark:bg-gray-800 rounded-xl max-w-sm w-full shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 text-center">
              <div className="w-14 h-14 bg-red-100 dark:bg-red-900/30 rounded-full flex items-center justify-center mx-auto mb-3">
                <Trash className="text-red-500" size={26} />
              </div>
              <h3 className="text-base font-bold text-gray-800 dark:text-gray-200 mb-1">
                Delete Attendance
              </h3>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Delete attendance for{" "}
                <span className="font-semibold">
                  {getEmployeeName(selectedRecord)}
                </span>{" "}
                on{" "}
                <span className="font-semibold">
                  {selectedRecord.date || selectedRecord.log_date}
                </span>
                ?
              </p>
            </div>
            <div className="flex gap-2 p-4 pt-0">
              <button
                onClick={() => setShowDeleteModal(false)}
                className="flex-1 py-2 bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-lg text-sm font-medium hover:bg-gray-200 dark:hover:bg-gray-600"
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteConfirm}
                disabled={deleteSubmitting}
                className="flex-1 py-2 bg-red-500 text-white rounded-lg text-sm font-medium hover:bg-red-600 disabled:opacity-50 flex items-center justify-center gap-1.5"
              >
                {deleteSubmitting ? (
                  <>
                    <i className="fas fa-spinner fa-spin"></i> Deleting...
                  </>
                ) : (
                  <>
                    <Trash size={14} /> Delete
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Attendances;