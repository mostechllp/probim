// file: src/admin/components/attendance/ManualAttendanceModal.jsx
import { useState, useEffect, useRef, useCallback } from "react";
import { useDispatch, useSelector } from "react-redux";
import { showToast } from "../../../components/common/Toast";
import apiClient from "../../../utils/apiClient";
import MapView from "../../../employee/components/common/MapView";
import { TimeInputWorking } from "../../../employee/components/common/TimeInputForWorkingHrs";

// ─── Helpers (same as MissedPunchModal) ─────────────────────────────────
const getBrowserTimezone = () =>
  Intl.DateTimeFormat().resolvedOptions().timeZone;

const formatHoursAndMinutes = (minutes) => {
  if (!minutes || minutes <= 0) return "0h 0m";
  const hrs = Math.floor(minutes / 60);
  const mins = Math.round(minutes % 60);
  if (hrs === 0 && mins === 0) return "0h 0m";
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
};

const formatTimeDisplay = (time) => {
  if (!time) return "0 min";
  const num = parseFloat(time);
  if (isNaN(num) || num === 0) return "0 min";
  const hours = Math.floor(num / 60);
  const minutes = Math.round(num % 60);
  if (hours === 0) return `${minutes} min`;
  if (minutes === 0) return `${hours} hr${hours > 1 ? "s" : ""}`;
  return `${hours} hr ${minutes} min`;
};

const convertTo12Hour = (time24) => {
  if (!time24) return "";
  const [hours, minutes] = time24.split(":");
  const h = parseInt(hours, 10);
  const ampm = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 || 12;
  return `${h12}:${minutes} ${ampm}`;
};

const extractCountryFromAddress = (address) => {
  if (!address) return "Unknown";
  const parts = address.split(",").map((s) => s.trim());
  return parts[parts.length - 1] || "Unknown";
};

const getTimezoneFromCoordinates = async (latitude, longitude) => {
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=10&addressdetails=1`,
    );
    const data = await res.json();
    if (data?.address) {
      const country = data.address.country || "";
      const tzMap = {
        "United Arab Emirates": { timezone: "Asia/Dubai", offset: 240 },
        "Saudi Arabia": { timezone: "Asia/Riyadh", offset: 180 },
        India: { timezone: "Asia/Kolkata", offset: 330 },
        "United States": { timezone: "America/New_York", offset: -300 },
        "United Kingdom": { timezone: "Europe/London", offset: 60 },
        Australia: { timezone: "Australia/Sydney", offset: 660 },
        Singapore: { timezone: "Asia/Singapore", offset: 480 },
        Malaysia: { timezone: "Asia/Kuala_Lumpur", offset: 480 },
        Philippines: { timezone: "Asia/Manila", offset: 480 },
        Japan: { timezone: "Asia/Tokyo", offset: 540 },
        "South Korea": { timezone: "Asia/Seoul", offset: 540 },
        China: { timezone: "Asia/Shanghai", offset: 480 },
        "Hong Kong": { timezone: "Asia/Hong_Kong", offset: 480 },
        Taiwan: { timezone: "Asia/Taipei", offset: 480 },
        Thailand: { timezone: "Asia/Bangkok", offset: 420 },
        Vietnam: { timezone: "Asia/Ho_Chi_Minh", offset: 420 },
        Indonesia: { timezone: "Asia/Jakarta", offset: 420 },
        Pakistan: { timezone: "Asia/Karachi", offset: 300 },
        Bangladesh: { timezone: "Asia/Dhaka", offset: 360 },
        "Sri Lanka": { timezone: "Asia/Colombo", offset: 330 },
      };
      let tz = tzMap[country];
      if (!tz) {
        for (const [k, v] of Object.entries(tzMap)) {
          if (country.includes(k) || k.includes(country)) {
            tz = v;
            break;
          }
        }
      }
      if (tz) {
        return {
          timezone: tz.timezone,
          timezone_offset_minutes: tz.offset,
          country,
        };
      }
    }
    const browserTz = getBrowserTimezone();
    const now = new Date();
    const tzDate = new Date(
      now.toLocaleString("en-US", { timeZone: browserTz }),
    );
    const utcDate = new Date(now.toLocaleString("en-US", { timeZone: "UTC" }));
    return {
      timezone: browserTz,
      timezone_offset_minutes: Math.round(
        (tzDate.getTime() - utcDate.getTime()) / 60000,
      ),
      country: data?.address?.country || "Unknown",
    };
  } catch {
    const browserTz = getBrowserTimezone();
    const now = new Date();
    const tzDate = new Date(
      now.toLocaleString("en-US", { timeZone: browserTz }),
    );
    const utcDate = new Date(now.toLocaleString("en-US", { timeZone: "UTC" }));
    return {
      timezone: browserTz,
      timezone_offset_minutes: Math.round(
        (tzDate.getTime() - utcDate.getTime()) / 60000,
      ),
      country: "Unknown",
    };
  }
};

const formatTimeOnly = (timeStr) => {
  if (!timeStr) return null;
  if (timeStr.split(":").length === 3) return timeStr;
  if (timeStr.split(":").length === 2) return `${timeStr}:00`;
  return timeStr;
};

// Strip seconds from "HH:MM:SS" → "HH:MM" for <input type="time">
// Strip seconds and date from "YYYY-MM-DD HH:MM:SS" or "HH:MM:SS" → "HH:MM"
const stripSeconds = (t) => {
  if (!t) return "";
  const str = String(t).trim();

  // If it's a full datetime (contains a space), take only the time part
  const timePart = str.includes(" ") ? str.split(" ")[1] : str;

  const parts = timePart.split(":");
  if (parts.length >= 2) {
    return `${String(parts[0]).padStart(2, "0")}:${String(parts[1]).padStart(2, "0")}`;
  }
  return timePart;
};

// Convert "DD/MM/YYYY" or "YYYY-MM-DD" → "YYYY-MM-DD"
const normaliseDateForInput = (dateStr) => {
  if (!dateStr) return "";
  const s = String(dateStr).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const slash = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (slash) {
    const [, d, m, y] = slash;
    return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  }
  const dash = s.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
  if (dash) {
    const [, d, m, y] = dash;
    return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  }
  const d = new Date(s);
  if (!isNaN(d.getTime())) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
  return "";
};

// Combine date (YYYY-MM-DD) + time (HH:MM) → "YYYY-MM-DD HH:MM:SS"
const toDateTimeString = (dateStr, timeStr) => {
  if (!dateStr || !timeStr) return null;
  const datePart = normaliseDateForInput(dateStr);
  if (!datePart) return null;
  const parts = String(timeStr).split(":");
  const hh = String(parts[0] || "00").padStart(2, "0");
  const mm = String(parts[1] || "00").padStart(2, "0");
  const ss = String(parts[2] || "00").padStart(2, "0");
  return `${datePart} ${hh}:${mm}:${ss}`;
};

const isPermissionBlocked = async () => {
  try {
    const status = await navigator.permissions.query({ name: "geolocation" });
    return status.state === "denied";
  } catch {
    return false;
  }
};

// Retries quietly on errors, and rejects only if no position ever arrives
const getPositionPatiently = () =>
  new Promise((resolve, reject) => {
    let done = false;
    let lastError = null;
    let retryTimer = null;
    let giveUpTimer = null;

    const finish = (callback, value) => {
      if (done) return;
      done = true;
      clearTimeout(retryTimer);
      clearTimeout(giveUpTimer);
      clearTimeout(hardStop);
      callback(value);
    };

    // Safety net so the spinner can never run forever
    const hardStop = setTimeout(
      () => finish(reject, lastError || { code: 3 }),
      60000,
    );

    const attempt = () => {
      if (done) return;
      navigator.geolocation.getCurrentPosition(
        (pos) => finish(resolve, pos),
        async (error) => {
          if (done) return;
          lastError = error;
          clearTimeout(retryTimer);
          retryTimer = setTimeout(attempt, 1000);

          if (giveUpTimer) return;
          giveUpTimer = setTimeout(() => finish(reject, lastError), 20000);

          // Really blocked in browser settings: don't make the user wait long
          if (error.code === 1 && (await isPermissionBlocked()) && !done) {
            clearTimeout(giveUpTimer);
            giveUpTimer = setTimeout(() => finish(reject, lastError), 4000);
          }
        },
        { enableHighAccuracy: false, timeout: 15000, maximumAge: 60000 },
      );
    };

    attempt();
  });

// ─── Main modal ─────────────────────────────────────────────────────────
const ManualAttendanceModal = ({
  isOpen,
  onClose,
  onSubmit,
  submitting,
  employeeOptions = [],
  initialData = null,
}) => {
  const dispatch = useDispatch();
  const { user } = useSelector((state) => state.auth);

  const [employeeId, setEmployeeId] = useState("");
  const [date, setDate] = useState(new Date().toISOString().split("T")[0]);
  const [punchInTime, setPunchInTime] = useState("");
  const [punchOutTime, setPunchOutTime] = useState("");
  const [projects, setProjects] = useState([]);
  const [projectTimes, setProjectTimes] = useState({});
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [timezone, setTimezone] = useState(getBrowserTimezone());
  const [timezoneOffset, setTimezoneOffset] = useState(
    -new Date().getTimezoneOffset(),
  );
  const [maxWorkingHours, setMaxWorkingHours] = useState(0);
  const [totalHours, setTotalHours] = useState(0);
  const [confirmNoProjects, setConfirmNoProjects] = useState(false);
  const [errors, setErrors] = useState({});

  // Location
  const [location, setLocation] = useState(null);
  const [isLoadingLocation, setIsLoadingLocation] = useState(false);
  const [showLocationPicker, setShowLocationPicker] = useState(false);
  const [tempLocation, setTempLocation] = useState(null);

  // Search
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showSearchResults, setShowSearchResults] = useState(false);
  const searchTimeoutRef = useRef(null);

  const [hasUserEditedTimes, setHasUserEditedTimes] = useState(false);
  const isSubmittingRef = useRef(false);

  const isEdit = !!initialData;

  // Initialise form when opened
  useEffect(() => {
    if (!isOpen) return;
    if (isSubmittingRef.current) return;

    if (isEdit) {
      const rawCandidates = [
        initialData.user?.id,
        initialData.user_id,
        initialData.userid,
        initialData.user?.employee?.id,
        initialData.employee?.id,
        initialData.employee_id,
      ].filter((v) => v !== null && v !== undefined && v !== "");

      const matched =
        employeeOptions.find((e) =>
          rawCandidates.some(
            (c) =>
              String(e.id) === String(c) ||
              String(e.user_id ?? "") === String(c),
          ),
        ) || null;

      setEmployeeId(
        matched ? String(matched.id) : String(rawCandidates[0] ?? ""),
      );
      setDate(
        initialData.date
          ? normaliseDateForInput(initialData.date)
          : new Date().toISOString().split("T")[0],
      );
      setPunchInTime(
        initialData.punch_in && initialData.punch_in !== "--"
          ? stripSeconds(initialData.punch_in)
          : "",
      );
      setPunchOutTime(
        initialData.punch_out && initialData.punch_out !== "--"
          ? stripSeconds(initialData.punch_out)
          : "",
      );
      setLocation(initialData.location || null);
      if (initialData.timezone) setTimezone(initialData.timezone);
      if (initialData.project_times?.length) {
        const map = {};
        initialData.project_times.forEach((pt) => {
          map[pt.project_id] = String(pt.time_minutes);
        });
        setProjectTimes(map);
      } else {
        setProjectTimes({});
      }
    } else {
      // reset for add
      setEmployeeId("");
      setDate(new Date().toISOString().split("T")[0]);
      setPunchInTime("");
      setPunchOutTime("");
      setLocation(null);
      setProjectTimes({});
      setTimezone(getBrowserTimezone());
      setTimezoneOffset(-new Date().getTimezoneOffset());
    }

    setErrors({});
    setConfirmNoProjects(false);
    setTotalHours(0);
    setMaxWorkingHours(0);
    setProjects([]);
    setShowLocationPicker(false);
    setSearchQuery("");
    setSearchResults([]);
    setShowSearchResults(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, isEdit, initialData, employeeOptions]);

  // Fetch projects when employee changes
  useEffect(() => {
    if (!isOpen || !employeeId) {
      setProjects([]);
      return;
    }

    // Look up the option that matches what's currently selected
    const selected = employeeOptions.find(
      (e) =>
        String(e.id) === String(employeeId) ||
        String(e.user_id ?? "") === String(employeeId),
    );

    // ⛔ If we can't find a matching employee option, do NOT hit the API
    // with a random id (the "100" case). Just clear projects.
    if (!selected) {
      console.warn(
        "[ManualAttendanceModal] Cannot resolve employee for projects fetch. employeeId =",
        employeeId,
      );
      setProjects([]);
      return;
    }

    const projectLookupId =
      selected.user_id ?? // ✅ 60
      selected.id; // ✅ 41

    fetchProjects(projectLookupId);
  }, [isOpen, employeeId, employeeOptions]);

  const fetchProjects = async (empId) => {
    try {
      setLoadingProjects(true);
      const res = await apiClient.get(`/admin/attendance/project-assignments/${empId}`);
      let data = [];
      if (Array.isArray(res.data?.data?.projects))
        data = res.data.data.projects;
      else if (Array.isArray(res.data?.projects)) data = res.data.projects;
      else if (Array.isArray(res.data?.data)) data = res.data.data;
      else if (Array.isArray(res.data)) data = res.data;
      setProjects(data);
    } catch (err) {
      console.error("Error fetching projects:", err);
      setProjects([]);
    } finally {
      setLoadingProjects(false);
    }
  };

  // Compute working hours
  const calculateWorkingHours = (inTime, outTime, dt) => {
    if (!inTime || !outTime) {
      setMaxWorkingHours(0);
      return;
    }
    const base = dt ? new Date(dt) : new Date();
    const parse = (t) => {
      const parts = t.split(":");
      return new Date(
        base.getFullYear(),
        base.getMonth(),
        base.getDate(),
        parseInt(parts[0]),
        parseInt(parts[1]) || 0,
        parseInt(parts[2]) || 0,
      );
    };
    try {
      const inDate = parse(inTime);
      let outDate = parse(outTime);
      if (outDate < inDate) outDate.setDate(outDate.getDate() + 1);
      const diffMin = Math.max(
        0,
        Math.min(Math.floor((outDate - inDate) / 60000), 24 * 60),
      );
      setMaxWorkingHours(diffMin);
    } catch {
      setMaxWorkingHours(0);
    }
  };

  useEffect(() => {
    if (isOpen) {
      setHasUserEditedTimes(false);
    }
  }, [isOpen]);

   useEffect(() => {
    if (isOpen && punchInTime && punchOutTime) {
      calculateWorkingHours(punchInTime, punchOutTime, date);

      // ✅ Only reset project times if the user manually changed the times
      if (isEdit && hasUserEditedTimes) {
        setProjectTimes({});
        setHasUserEditedTimes(false); // Reset flag so it doesn't loop
      }
    }
  }, [punchInTime, punchOutTime, date, isOpen, isEdit, hasUserEditedTimes]);

  // Sum project times
  useEffect(() => {
    let total = 0;
    Object.values(projectTimes).forEach((t) => {
      if (t) {
        const n = parseFloat(t);
        if (!isNaN(n)) total += n;
      }
    });
    setTotalHours(Math.round(total * 100) / 100);
  }, [projectTimes]);

  const locationRequestRef = useRef(0);

  // Ignore a pending request if the modal is closed or unmounted
  useEffect(() => {
    setIsLoadingLocation(false);
    return () => {
      locationRequestRef.current += 1;
    };
  }, [isOpen]);

  const getCurrentLocation = async () => {
    if (!navigator.geolocation) {
      showToast("Geolocation not supported by your browser", "error");
      return;
    }

    const requestId = ++locationRequestRef.current;
    const isStale = () => requestId !== locationRequestRef.current;

    setIsLoadingLocation(true);
    setErrors((prev) => ({ ...prev, location: undefined }));

    let coords;
    try {
      ({ coords } = await getPositionPatiently());
    } catch (error) {
      if (isStale()) return;
      console.error("Geolocation error:", error);
      setIsLoadingLocation(false);
      const messages = {
        1: "Location permission denied. Please allow location access in your browser settings.",
        2: "Unable to determine your location. Please check your internet connection.",
        3: "Location request timed out. Please try again.",
      };
      showToast(messages[error.code] || "Failed to get location.", "error");
      return;
    }

    const { latitude, longitude } = coords;
    let address = `${latitude}, ${longitude}`;
    try {
      const r = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=18&addressdetails=1`,
      );
      const data = await r.json();
      address = data.display_name || address;
    } catch (err) {
      console.warn("Reverse geocoding failed:", err);
    }

    const tzInfo = await getTimezoneFromCoordinates(latitude, longitude);
    if (isStale()) return;

    setLocation({
      latitude,
      longitude,
      address,
      work_location: address.includes("addressdetails")
        ? "Unknown"
        : tzInfo.country,
      timezone: tzInfo.timezone,
      timezone_offset_minutes: tzInfo.timezone_offset_minutes,
    });
    setTimezone(tzInfo.timezone);
    setTimezoneOffset(tzInfo.timezone_offset_minutes);
    setIsLoadingLocation(false);
    showToast("Location fetched successfully", "success");
  };

  // Location search
  const searchLocation = async (q) => {
    if (!q || q.trim().length < 2) {
      setSearchResults([]);
      setShowSearchResults(false);
      return;
    }
    setIsSearching(true);
    try {
      const r = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(q)}&limit=5&addressdetails=1`,
      );
      const data = await r.json();
      setSearchResults(
        data.map((i) => ({
          lat: parseFloat(i.lat),
          lon: parseFloat(i.lon),
          display_name: i.display_name,
          address: i.display_name,
        })),
      );
      setShowSearchResults(true);
    } catch {
      setSearchResults([]);
    } finally {
      setIsSearching(false);
    }
  };

  const handleSearchChange = (e) => {
    const v = e.target.value;
    setSearchQuery(v);
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    searchTimeoutRef.current = setTimeout(() => searchLocation(v), 500);
  };

  const selectSearchResult = async (r) => {
    const tz = await getTimezoneFromCoordinates(r.lat, r.lon);
    setTempLocation({
      latitude: r.lat,
      longitude: r.lon,
      address: r.address,
      work_location: extractCountryFromAddress(r.address),
      timezone: tz.timezone,
      timezone_offset_minutes: tz.timezone_offset_minutes,
    });
    setSearchQuery("");
    setSearchResults([]);
    setShowSearchResults(false);
  };

  const openLocationPicker = () => {
    setTempLocation(location ? { ...location } : null);
    setShowLocationPicker(true);
    setSearchQuery("");
    setSearchResults([]);
    setShowSearchResults(false);
  };

  const saveLocation = () => {
    if (tempLocation) {
      setLocation(tempLocation);
      setTimezone(tempLocation.timezone || getBrowserTimezone());
      setTimezoneOffset(
        tempLocation.timezone_offset_minutes ?? -new Date().getTimezoneOffset(),
      );
      showToast("Location updated", "success");
    }
    setShowLocationPicker(false);
    setSearchQuery("");
  };

  const cancelLocationEdit = () => {
    setShowLocationPicker(false);
    setTempLocation(null);
    setSearchQuery("");
    setSearchResults([]);
    setShowSearchResults(false);
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
  };

  const handleMapClick = async (lat, lng) => {
    if (!tempLocation) return;
    const tz = await getTimezoneFromCoordinates(lat, lng);
    setTempLocation({
      ...tempLocation,
      latitude: lat,
      longitude: lng,
      timezone: tz.timezone || tempLocation.timezone,
      timezone_offset_minutes:
        tz.timezone_offset_minutes ?? tempLocation.timezone_offset_minutes,
    });
  };

  const handleTimeChange = (projectId, time) => {
    if (time === "" || time === null || time === undefined) {
      setProjectTimes((p) => ({ ...p, [projectId]: "" }));
      return;
    }
    const n = parseFloat(time);
    if (!isNaN(n) && n >= 0) {
      const capped =
        maxWorkingHours > 0 && n > maxWorkingHours ? maxWorkingHours : n;
      setProjectTimes((p) => ({
        ...p,
        [projectId]: String(Math.round(capped)),
      }));
    } else if (time === "." || time === "0") {
      setProjectTimes((p) => ({ ...p, [projectId]: time }));
    }
  };

  const getSelectedEmployee = () =>
    employeeOptions.find(
      (e) =>
        String(e.id) === String(employeeId) ||
        String(e.user_id ?? "") === String(employeeId),
    );

  const validate = () => {
    const errs = {};
    if (!employeeId) errs.employee_id = "Employee is required";
    if (!date) errs.date = "Date is required";
    if (!punchInTime) errs.punch_in = "Punch-in time is required";
    if (!punchOutTime) errs.punch_out = "Punch-out time is required";
    if (!location || !location.latitude || !location.longitude)
      errs.location = "Location is required";

    // ─── NEW DATE/TIME VALIDATIONS ─────────────────────────────────────
    if (date) {
      const todayStr = new Date().toISOString().split("T")[0]; // YYYY-MM-DD

      // 1. Check for Future Date
      if (date > todayStr) {
        errs.date = "Future dates are not allowed.";
      }
      // 2. Check for Future Time (only if the selected date is today)
      else if (date === todayStr) {
        if (punchInTime) {
          const now = new Date();
          const currentHHMM = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
          if (punchInTime > currentHHMM) {
            errs.punch_in = "Punch-in time cannot be in the future.";
          }
        }

        if (punchOutTime) {
          const now = new Date();
          const currentHHMM = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
          if (punchOutTime > currentHHMM) {
            errs.punch_out = "Punch-out time cannot be in the future.";
          }
        }
      }

      // 3. Basic Time Order Check (Punch Out must be after Punch In)
      if (punchInTime && punchOutTime && punchOutTime < punchInTime) {
        // If it's the same day and punch out is earlier, throw an error.
        // (If overnight shifts are allowed, you might want to skip this check)
        errs.punch_out = "Punch-out time must be after punch-in time.";
      }
    }

    // ─── PROJECT VALIDATIONS ───────────────────────────────────────────
    if (projects.length > 0) {
      const anyFilled = projects.some(
        (p) => parseFloat(projectTimes[p.id] || 0) > 0,
      );
      if (!anyFilled) errs.projects = "Enter time for at least one project";
      else if (totalHours === 0) errs.projects = "Total hours cannot be zero";
      else if (maxWorkingHours > 0 && totalHours > maxWorkingHours)
        errs.projects = `Total exceeds working hours (${formatHoursAndMinutes(maxWorkingHours)})`;
    } else if (!confirmNoProjects) {
      errs.projects = "Confirm submitting without projects";
    }

    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

    const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) {
      showToast("Please fix validation errors", "error");
      return;
    }
    
    isSubmittingRef.current = true; // ✅ ADD THIS
    
    const selectedEmp = getSelectedEmployee();

    const projectTimesArr = projects
      .map((p) => ({
        project_id: parseInt(p.id),
        time_minutes: Math.round(parseFloat(projectTimes[p.id] || 0)),
      }))
      .filter((pt) => pt.time_minutes > 0);

    const payload = {
      employee_id: selectedEmp?.id ?? employeeId,
      user_id: selectedEmp?.user_id ?? selectedEmp?.userId ?? null,
      date,
      punch_in: formatTimeOnly(punchInTime),
      punch_out: formatTimeOnly(punchOutTime),
      timezone,
      location: {
        latitude: location.latitude,
        longitude: location.longitude,
        address: location.address,
        work_location:
          location.work_location || extractCountryFromAddress(location.address),
        timezone: location.timezone || timezone,
        timezone_offset_minutes:
          location.timezone_offset_minutes ?? timezoneOffset,
      },
      project_times: projectTimesArr.length ? projectTimesArr : null,
    };

    try {
      await onSubmit(payload);
    } finally {
      isSubmittingRef.current = false; // ✅ ADD THIS
    }
  };

  if (!isOpen) return null;

  const isSubmitDisabled =
    submitting || !employeeId || !punchInTime || !punchOutTime || !location;

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-[60] p-4 animate-fade-in">
      <div className="bg-[var(--surface)] rounded-xl max-w-3xl w-full max-h-[90vh] shadow-2xl animate-slide-up flex flex-col">
        {/* Header */}
        <div className="flex justify-between items-center p-6 pb-4 border-b border-[var(--border)] flex-shrink-0">
          <h3 className="text-lg font-bold text-[var(--text)] flex items-center gap-2">
            <i
              className={`fas ${isEdit ? "fa-edit" : "fa-calendar-plus"} text-green-500`}
            ></i>
            {isEdit ? "Edit Attendance" : "Add Manual Attendance"}
          </h3>
          <button
            onClick={onClose}
            className="text-[var(--muted)] hover:text-[var(--text)] transition-colors"
          >
            <i className="fas fa-times text-xl"></i>
          </button>
        </div>

        {/* Body */}
        <form
          onSubmit={handleSubmit}
          className="overflow-y-auto flex-1 p-6 space-y-4"
        >
          {/* Employee */}
          <div>
            <label className="block text-sm font-medium text-[var(--text)] mb-1">
              <i className="fas fa-user text-green-500 mr-1"></i>
              Employee <span className="text-red-500">*</span>
            </label>
            <select
              value={employeeId}
              onChange={(e) => setEmployeeId(String(e.target.value))}
              disabled={isEdit}
              className={`w-full px-3 py-2 bg-[var(--surface2)] border rounded-lg text-[var(--text)] text-sm focus:outline-none focus:ring-2 focus:ring-green-500 focus:border-transparent ${
                errors.employee_id ? "border-red-500" : "border-[var(--border)]"
              } ${isEdit ? "opacity-75 cursor-not-allowed" : ""}`}
            >
              <option value="">Select Employee</option>
              {employeeOptions.map((emp) => (
                <option key={String(emp.id)} value={String(emp.id)}>
                  {emp.name}
                </option>
              ))}
            </select>
            {errors.employee_id && (
              <p className="text-xs text-red-500 mt-1">{errors.employee_id}</p>
            )}
          </div>

          {/* Date */}
          <div>
            <label className="block text-sm font-medium text-[var(--text)] mb-1">
              <i className="fas fa-calendar text-green-500 mr-1"></i>
              Date <span className="text-red-500">*</span>
            </label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className={`w-full px-3 py-2 bg-[var(--surface2)] border rounded-lg text-[var(--text)] text-sm focus:outline-none focus:ring-2 focus:ring-green-500 focus:border-transparent ${
                errors.date ? "border-red-500" : "border-[var(--border)]"
              }`}
            />
            {errors.date && (
              <p className="text-xs text-red-500 mt-1">{errors.date}</p>
            )}
          </div>

          {/* Punch In / Out */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-[var(--text)] mb-1">
                <i className="fas fa-clock text-green-500 mr-1"></i>
                Punch In <span className="text-red-500">*</span>
              </label>
              <input
                type="time"
                value={punchInTime}
                onChange={(e) => {
                  setPunchInTime(e.target.value);
                  setHasUserEditedTimes(true);
                }}
                step="60"
                className={`w-full px-3 py-2 bg-[var(--surface2)] border rounded-lg text-[var(--text)] text-sm focus:outline-none focus:ring-2 focus:ring-green-500 focus:border-transparent ${
                  errors.punch_in ? "border-red-500" : "border-[var(--border)]"
                }`}
              />
              {errors.punch_in && (
                <p className="text-xs text-red-500 mt-1">{errors.punch_in}</p>
              )}
              <p className="text-xs text-[var(--muted)] mt-1">
                TZ: {timezone} (UTC{timezoneOffset >= 0 ? "+" : ""}
                {Math.floor(timezoneOffset / 60)}:
                {String(Math.abs(timezoneOffset) % 60).padStart(2, "0")})
              </p>
            </div>
            <div>
              <label className="block text-sm font-medium text-[var(--text)] mb-1">
                <i className="fas fa-clock text-purple-500 mr-1"></i>
                Punch Out <span className="text-red-500">*</span>
              </label>
              <input
                type="time"
                value={punchOutTime}
                onChange={(e) => {
                  setPunchOutTime(e.target.value);
                  setHasUserEditedTimes(true);
                }}
                step="60"
                className={`w-full px-3 py-2 bg-[var(--surface2)] border rounded-lg text-[var(--text)] text-sm focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent ${
                  errors.punch_out ? "border-red-500" : "border-[var(--border)]"
                }`}
              />
              {errors.punch_out && (
                <p className="text-xs text-red-500 mt-1">{errors.punch_out}</p>
              )}
            </div>
          </div>

          {/* Location */}
          <div>
            <label className="block text-sm font-medium text-[var(--text)] mb-2">
              <i className="fas fa-map-marker-alt text-green-500 mr-1"></i>
              Location <span className="text-red-500">*</span>
            </label>
            {!location ? (
              <button
                type="button"
                onClick={getCurrentLocation}
                disabled={isLoadingLocation}
                className={`w-full py-3 px-4 border rounded-lg transition-all flex items-center justify-center gap-2 font-medium ${
                  isLoadingLocation
                    ? "bg-blue-500/20 border-blue-500/40 text-blue-700 dark:text-blue-300 cursor-wait"
                    : "bg-blue-500/10 border-blue-500/20 text-blue-600 dark:text-blue-400 hover:bg-blue-500/20 disabled:opacity-50 disabled:cursor-not-allowed"
                }`}
              >
                {isLoadingLocation ? (
                  <>
                    <i className="fas fa-spinner fa-spin text-lg"></i>
                    <span>Fetching location...</span>
                  </>
                ) : (
                  <>
                    <i className="fas fa-location-dot"></i> Get Current Location
                  </>
                )}
              </button>
            ) : (
              <div className="bg-[var(--surface2)] rounded-lg p-3 border border-[var(--border)]">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-[var(--text)] font-medium truncate">
                      {location.address}
                    </p>
                    <p className="text-xs text-[var(--muted)] mt-1">
                      <b>Country:</b>{" "}
                      {location.work_location ||
                        extractCountryFromAddress(location.address)}
                    </p>
                    <p className="text-xs text-[var(--muted)]">
                      <b>Coords:</b> {location.latitude?.toFixed(6)},{" "}
                      {location.longitude?.toFixed(6)}
                    </p>
                  </div>
                  <div className="flex gap-2 flex-shrink-0">
                    <button
                      type="button"
                      onClick={openLocationPicker}
                      className="px-3 py-1.5 bg-blue-500 text-white rounded-lg text-xs hover:bg-blue-600"
                    >
                      <i className="fas fa-edit mr-1"></i> Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setLocation(null)}
                      className="px-3 py-1.5 bg-red-500/10 text-red-500 rounded-lg text-xs hover:bg-red-500/20"
                    >
                      <i className="fas fa-times"></i>
                    </button>
                  </div>
                </div>
              </div>
            )}
            {errors.location && (
              <p className="text-xs text-red-500 mt-1">{errors.location}</p>
            )}
          </div>

          {/* Working hours summary */}
          {punchInTime && punchOutTime && (
            <div className="p-3 bg-blue-500/10 rounded-xl border border-blue-500/20">
              <div className="flex justify-between items-center">
                <div>
                  <span className="text-xs text-[var(--muted)]">
                    Working Hours:
                  </span>
                  <span className="ml-2 text-sm font-bold text-blue-500">
                    {formatHoursAndMinutes(maxWorkingHours)}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-[var(--muted)]">
                    Allocated:
                  </span>
                  <span
                    className={`ml-2 text-sm font-bold ${
                      totalHours > maxWorkingHours && maxWorkingHours > 0
                        ? "text-red-500"
                        : totalHours === 0
                          ? "text-gray-400"
                          : "text-green-500"
                    }`}
                  >
                    {formatHoursAndMinutes(totalHours)}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Projects */}
          <div>
            <label className="block text-sm font-medium text-[var(--text)] mb-1">
              <i className="fas fa-tasks text-green-500 mr-1"></i>
              Project Times{" "}
              {projects.length > 0 && <span className="text-red-500">*</span>}
              <span className="text-xs text-[var(--muted)] ml-2 font-normal">
                (At least one required)
              </span>
            </label>

            {!employeeId ? (
              <div className="text-center py-4 bg-[var(--surface2)] rounded-lg text-sm text-[var(--muted)]">
                Select an employee to load projects
              </div>
            ) : loadingProjects ? (
              <div className="text-center py-6">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-green-500 mx-auto"></div>
              </div>
            ) : projects.length === 0 ? (
              <div className="text-center py-4 bg-[var(--surface2)] rounded-lg">
                <p className="text-sm text-[var(--muted)]">
                  No projects assigned
                </p>
                <label className="mt-2 inline-flex items-center gap-2 text-sm text-[var(--text)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmNoProjects}
                    onChange={(e) => setConfirmNoProjects(e.target.checked)}
                    className="w-4 h-4"
                  />
                  I confirm submitting without projects
                </label>
              </div>
            ) : (
              <div className="space-y-2 max-h-[200px] overflow-y-auto pr-1">
                {projects.map((p) => {
                  const val = projectTimes[p.id] || "";
                  return (
                    <div
                      key={p.id}
                      className={`flex items-center justify-between gap-3 bg-[var(--surface2)] p-2.5 rounded-lg border ${
                        parseFloat(val) > 0
                          ? "border-green-500/30"
                          : "border-gray-300/30 dark:border-gray-600/30"
                      }`}
                    >
                      {/* ✅ Let the project name shrink instead of pushing the inputs */}
                      <div className="flex-1 min-w-0">
                        <p
                          className="text-sm font-semibold text-[var(--text)] truncate"
                          title={p.name}
                        >
                          {p.name}
                        </p>
                      </div>

                      {/* ✅ Prevent the input + label block from shrinking */}
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <div className="w-28 md:w-32">
                          <TimeInputWorking
                            value={val}
                            onChange={(e) =>
                              handleTimeChange(p.id, e.target.value)
                            }
                            maxHours={maxWorkingHours}
                          />
                        </div>
                        <span className="text-xs text-[var(--muted)] w-20 text-right whitespace-nowrap">
                          {formatTimeDisplay(val)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            {errors.projects && (
              <p className="text-xs text-red-500 mt-1">{errors.projects}</p>
            )}
          </div>
        </form>

        {/* Footer */}
        <div className="flex gap-3 p-4 border-t border-[var(--border)] flex-shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2.5 px-4 bg-[var(--surface2)] border border-[var(--border)] rounded-lg text-[var(--text)] font-medium text-sm hover:bg-[var(--surface3)]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={isSubmitDisabled}
            className="flex-1 py-2.5 px-4 bg-green-500 text-white rounded-lg font-medium text-sm hover:bg-green-600 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
          >
            {submitting ? (
              <>
                <i className="fas fa-spinner fa-spin"></i> Saving...
              </>
            ) : (
              <>
                <i className="fas fa-save"></i> {isEdit ? "Update" : "Save"}
              </>
            )}
          </button>
        </div>
      </div>

      {/* Location picker */}
      {showLocationPicker && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-[70] p-4">
          <div className="bg-[var(--surface)] rounded-xl max-w-2xl w-full max-h-[90vh] shadow-2xl flex flex-col">
            <div className="flex justify-between items-center p-4 border-b border-[var(--border)]">
              <h3 className="text-lg font-bold text-[var(--text)]">
                <i className="fas fa-map-marked-alt text-blue-500 mr-2"></i>
                Edit Location
              </h3>
              <button
                onClick={cancelLocationEdit}
                className="text-[var(--muted)] hover:text-[var(--text)]"
              >
                <i className="fas fa-times text-xl"></i>
              </button>
            </div>
            <div className="p-4 overflow-y-auto flex-1">
              <div className="mb-3 relative">
                <label className="block text-sm font-medium mb-1">
                  Search Location
                </label>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={handleSearchChange}
                  placeholder="Search city or address..."
                  className="w-full px-3 py-2 bg-[var(--surface2)] border border-[var(--border)] rounded-lg text-sm"
                />
                {showSearchResults && searchResults.length > 0 && (
                  <div className="absolute z-10 w-full mt-1 bg-[var(--surface)] border border-[var(--border)] rounded-lg shadow-lg max-h-[200px] overflow-y-auto">
                    {searchResults.map((r, i) => (
                      <button
                        type="button"
                        key={i}
                        onClick={() => selectSearchResult(r)}
                        className="w-full text-left px-3 py-2 hover:bg-[var(--surface2)] text-sm border-b border-[var(--border)] last:border-b-0"
                      >
                        {r.display_name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="h-[280px] rounded-xl overflow-hidden border border-[var(--border)]">
                {Number.isFinite(parseFloat(tempLocation?.latitude)) &&
                  Number.isFinite(parseFloat(tempLocation?.longitude)) && (
                    <MapView
                      latitude={parseFloat(tempLocation.latitude)}
                      longitude={parseFloat(tempLocation.longitude)}
                      address={tempLocation.address}
                      onMapClick={handleMapClick}
                      interactive={true}
                    />
                  )}
              </div>
              <div className="mt-3">
                <label className="block text-sm font-medium mb-1">
                  Address
                </label>
                <input
                  type="text"
                  value={tempLocation?.address || ""}
                  onChange={(e) =>
                    setTempLocation({
                      ...tempLocation,
                      address: e.target.value,
                      work_location: extractCountryFromAddress(e.target.value),
                    })
                  }
                  className="w-full px-3 py-2 bg-[var(--surface2)] border border-[var(--border)] rounded-lg text-sm"
                />
              </div>
            </div>
            <div className="flex gap-3 p-4 border-t border-[var(--border)]">
              <button
                type="button"
                onClick={cancelLocationEdit}
                className="flex-1 py-2 px-4 bg-[var(--surface2)] border border-[var(--border)] rounded-lg text-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={saveLocation}
                className="flex-1 py-2 px-4 bg-blue-500 text-white rounded-lg text-sm"
              >
                <i className="fas fa-save mr-1"></i> Save Location
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ManualAttendanceModal;
