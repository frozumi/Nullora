use crate::plan::{Action, Cond, FilterSpec, Layer};
use std::collections::{hash_map::Entry, HashMap};
use std::ffi::c_void;
use std::net::IpAddr;
use std::os::windows::ffi::OsStrExt;
use std::path::{Path, PathBuf};
use std::ptr::{null, null_mut};
use windows_sys::core::GUID;
use windows_sys::Win32::Foundation::{
    ERROR_FILE_NOT_FOUND, ERROR_PATH_NOT_FOUND, FWP_E_ALREADY_EXISTS, FWP_E_FILTER_NOT_FOUND,
    FWP_E_PROVIDER_NOT_FOUND, FWP_E_SUBLAYER_NOT_FOUND, HANDLE,
};
use windows_sys::Win32::NetworkManagement::WindowsFilteringPlatform::*;
use windows_sys::Win32::System::Rpc::RPC_C_AUTHN_WINNT;

pub const PROVIDER_KEY: GUID = GUID::from_u128(0x6e756c6c_6f72_4101_8000_70726f766964);
pub const SUBLAYER_KEY: GUID = GUID::from_u128(0x6e756c6c_6f72_4102_8000_7375626c6179);
const ENUM_PAGE: u32 = 256;
const ACCESS_DENIED: u32 = 5;

#[derive(Debug, thiserror::Error)]
pub enum WfpError {
    #[error("{op} failed: WFP code 0x{code:08X}{}", if *.code == ACCESS_DENIED { " (run as administrator)" } else { "" })]
    Call { op: &'static str, code: u32 },
    #[error("FwpmGetAppIdFromFileName0 could not find a program file")]
    MissingAppPath(PathBuf),
    #[error("invalid address prefix in filter")]
    InvalidPrefix,
}

pub type Result<T> = std::result::Result<T, WfpError>;

fn check(op: &'static str, code: u32) -> Result<()> {
    match code {
        0 => Ok(()),
        code => Err(WfpError::Call { op, code }),
    }
}

fn is(code: u32, err: i32) -> bool {
    code == err as u32
}

fn same_key(a: GUID, b: GUID) -> bool {
    (a.data1, a.data2, a.data3, a.data4) == (b.data1, b.data2, b.data3, b.data4)
}

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(Some(0)).collect()
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Session {
    Dynamic,
    Persistent,
}

pub struct Engine {
    handle: HANDLE,
    session: Session,
}

impl Engine {
    pub fn open(session: Session) -> Result<Self> {
        let mut s: FWPM_SESSION0 = unsafe { std::mem::zeroed() };
        if session == Session::Dynamic {
            s.flags = FWPM_SESSION_FLAG_DYNAMIC;
        }
        let mut handle: HANDLE = null_mut();
        let code = unsafe { FwpmEngineOpen0(null(), RPC_C_AUTHN_WINNT, null(), &s, &mut handle) };
        check("FwpmEngineOpen0", code)?;
        Ok(Self { handle, session })
    }

    fn persistent(&self) -> bool {
        self.session == Session::Persistent
    }

    pub fn transaction(&self) -> Result<Txn<'_>> {
        check("FwpmTransactionBegin0", unsafe {
            FwpmTransactionBegin0(self.handle, 0)
        })?;
        Ok(Txn {
            engine: self,
            open: true,
        })
    }

    pub fn ensure_provider(&self) -> Result<()> {
        let mut name = wide("Nullora");
        let mut desc = wide("Nullora kill switch for Claude");
        let mut provider_key = PROVIDER_KEY;
        let persistent = u32::from(self.persistent());

        let mut p: FWPM_PROVIDER0 = unsafe { std::mem::zeroed() };
        p.providerKey = PROVIDER_KEY;
        p.displayData.name = name.as_mut_ptr();
        p.displayData.description = desc.as_mut_ptr();
        p.flags = persistent * FWPM_PROVIDER_FLAG_PERSISTENT;
        let code = unsafe { FwpmProviderAdd0(self.handle, &p, null_mut()) };
        if !is(code, FWP_E_ALREADY_EXISTS) {
            check("FwpmProviderAdd0", code)?;
        }

        let mut l: FWPM_SUBLAYER0 = unsafe { std::mem::zeroed() };
        l.subLayerKey = SUBLAYER_KEY;
        l.displayData.name = name.as_mut_ptr();
        l.displayData.description = desc.as_mut_ptr();
        l.flags = persistent * FWPM_SUBLAYER_FLAG_PERSISTENT;
        l.providerKey = &mut provider_key;
        l.weight = u16::MAX;
        let code = unsafe { FwpmSubLayerAdd0(self.handle, &l, null_mut()) };
        if !is(code, FWP_E_ALREADY_EXISTS) {
            check("FwpmSubLayerAdd0", code)?;
        }
        Ok(())
    }

    pub fn add_filter(&self, spec: &FilterSpec) -> Result<u64> {
        self.add_resolved_filter(spec, &mut HashMap::new())
    }

    fn add_resolved_filter<'a>(
        &self,
        spec: &'a FilterSpec,
        apps: &mut HashMap<&'a Path, AppId>,
    ) -> Result<u64> {
        let mut store = CondStore::default();
        let mut conds = spec
            .conds
            .iter()
            .map(|c| store.condition(c, apps))
            .collect::<Result<Vec<_>>>()?;
        let mut name = wide(&format!("Nullora: {}", spec.name));
        let mut provider_key = PROVIDER_KEY;

        let mut f: FWPM_FILTER0 = unsafe { std::mem::zeroed() };
        f.displayData.name = name.as_mut_ptr();
        f.flags = if self.persistent() {
            FWPM_FILTER_FLAG_PERSISTENT
        } else {
            FWPM_FILTER_FLAG_NONE
        };
        f.providerKey = &mut provider_key;
        f.layerKey = layer_key(spec.layer);
        f.subLayerKey = SUBLAYER_KEY;
        f.weight.r#type = FWP_UINT8;
        f.weight.Anonymous.uint8 = spec.weight;
        f.numFilterConditions = conds.len() as u32;
        f.filterCondition = if conds.is_empty() {
            null_mut()
        } else {
            conds.as_mut_ptr()
        };
        f.action.r#type = match spec.action {
            Action::Permit => FWP_ACTION_PERMIT,
            Action::Block => FWP_ACTION_BLOCK,
        };
        let mut id = 0u64;
        let code = unsafe { FwpmFilterAdd0(self.handle, &f, null_mut(), &mut id) };
        check("FwpmFilterAdd0", code)?;
        Ok(id)
    }

    pub fn delete_filter(&self, id: u64) -> Result<()> {
        let code = unsafe { FwpmFilterDeleteById0(self.handle, id) };
        if is(code, FWP_E_FILTER_NOT_FOUND) {
            return Ok(());
        }
        check("FwpmFilterDeleteById0", code)
    }

    pub fn apply(&self, plan: &[FilterSpec]) -> Result<Vec<u64>> {
        self.replace(&[], plan)
    }

    pub fn replace(&self, old: &[u64], new: &[FilterSpec]) -> Result<Vec<u64>> {
        let txn = self.transaction()?;
        let ids = self.swap_filters(old, new)?;
        txn.commit()?;
        Ok(ids)
    }

    pub fn replace_owned_filters(&self, new: &[FilterSpec]) -> Result<Vec<u64>> {
        let txn = self.transaction()?;
        let old = self.our_filters()?;
        let ids = self.swap_filters(&old, new)?;
        txn.commit()?;
        Ok(ids)
    }

    fn swap_filters(&self, old: &[u64], new: &[FilterSpec]) -> Result<Vec<u64>> {
        let mut apps = HashMap::new();
        let ids = new
            .iter()
            .map(|spec| self.add_resolved_filter(spec, &mut apps))
            .collect::<Result<Vec<_>>>()?;
        old.iter().try_for_each(|&id| self.delete_filter(id))?;
        Ok(ids)
    }

    pub fn our_filters(&self) -> Result<Vec<u64>> {
        self.filter_ids(
            FWP_FILTER_ENUM_FLAG_INCLUDE_DISABLED | FWP_FILTER_ENUM_FLAG_INCLUDE_BOOTTIME,
        )
    }

    pub fn active_filter_ids(&self) -> Result<Vec<u64>> {
        self.filter_ids(0)
    }

    fn filter_ids(&self, flags: u32) -> Result<Vec<u64>> {
        let mut ids = Vec::new();
        self.visit_owned_filters(flags, |filter| {
            ids.push(filter.filterId);
            Ok(())
        })?;
        Ok(ids)
    }

    pub fn active_filters_match(&self, ids: &[u64], plan: &[FilterSpec]) -> Result<bool> {
        let mut expected: HashMap<_, _> = ids.iter().copied().zip(plan).collect();
        if ids.len() != plan.len() || expected.len() != plan.len() {
            return Ok(false);
        }
        let mut matched = true;
        let mut apps = HashMap::new();
        self.visit_owned_filters(0, |filter| {
            let Some(spec) = expected.remove(&filter.filterId) else {
                matched = false;
                return Ok(());
            };
            matched &= filter_matches(filter, spec, self.persistent(), &mut apps)?;
            Ok(())
        })?;
        Ok(matched && expected.is_empty())
    }

    fn visit_owned_filters(
        &self,
        flags: u32,
        mut visit: impl FnMut(&FWPM_FILTER0) -> Result<()>,
    ) -> Result<()> {
        for layer in Layer::ALL {
            let mut provider_key = PROVIDER_KEY;
            let mut t: FWPM_FILTER_ENUM_TEMPLATE0 = unsafe { std::mem::zeroed() };
            t.providerKey = &mut provider_key;
            t.layerKey = layer_key(layer);
            t.enumType = FWP_FILTER_ENUM_OVERLAPPING;
            t.flags = flags;
            t.actionMask = u32::MAX;
            let mut eh: HANDLE = null_mut();
            check("FwpmFilterCreateEnumHandle0", unsafe {
                FwpmFilterCreateEnumHandle0(self.handle, &t, &mut eh)
            })?;
            let page = self.enum_all(eh, &mut visit);
            unsafe { FwpmFilterDestroyEnumHandle0(self.handle, eh) };
            page?;
        }
        Ok(())
    }

    fn enum_all(
        &self,
        eh: HANDLE,
        visit: &mut impl FnMut(&FWPM_FILTER0) -> Result<()>,
    ) -> Result<()> {
        loop {
            let mut entries: *mut *mut FWPM_FILTER0 = null_mut();
            let mut n = 0u32;
            check("FwpmFilterEnum0", unsafe {
                FwpmFilterEnum0(self.handle, eh, ENUM_PAGE, &mut entries, &mut n)
            })?;
            if !entries.is_null() {
                // SAFETY: WFP owns the array and records until FwpmFreeMemory0 below.
                let page = unsafe { std::slice::from_raw_parts(entries, n as usize) };
                let result = page.iter().try_for_each(|&entry| {
                    if let Some(filter) = unsafe { entry.as_ref() } {
                        if same_key(filter.subLayerKey, SUBLAYER_KEY) {
                            visit(filter)?;
                        }
                    }
                    Ok(())
                });
                unsafe { FwpmFreeMemory0(&mut entries as *mut _ as *mut *mut c_void) };
                result?;
            }
            if n < ENUM_PAGE {
                return Ok(());
            }
        }
    }

    pub fn release_all(&self) -> Result<usize> {
        let txn = self.transaction()?;
        let ids = self.our_filters()?;
        ids.iter().try_for_each(|&id| self.delete_filter(id))?;
        let code = unsafe { FwpmSubLayerDeleteByKey0(self.handle, &SUBLAYER_KEY) };
        if !is(code, FWP_E_SUBLAYER_NOT_FOUND) {
            check("FwpmSubLayerDeleteByKey0", code)?;
        }
        let code = unsafe { FwpmProviderDeleteByKey0(self.handle, &PROVIDER_KEY) };
        if !is(code, FWP_E_PROVIDER_NOT_FOUND) {
            check("FwpmProviderDeleteByKey0", code)?;
        }
        txn.commit()?;
        Ok(ids.len())
    }
}

impl Drop for Engine {
    fn drop(&mut self) {
        unsafe { FwpmEngineClose0(self.handle) };
    }
}

pub struct Txn<'a> {
    engine: &'a Engine,
    open: bool,
}

impl Txn<'_> {
    pub fn commit(mut self) -> Result<()> {
        check("FwpmTransactionCommit0", unsafe {
            FwpmTransactionCommit0(self.engine.handle)
        })?;
        self.open = false;
        Ok(())
    }
}

impl Drop for Txn<'_> {
    fn drop(&mut self) {
        if self.open {
            unsafe { FwpmTransactionAbort0(self.engine.handle) };
        }
    }
}

fn layer_key(layer: Layer) -> GUID {
    match layer {
        Layer::ConnectV4 => FWPM_LAYER_ALE_AUTH_CONNECT_V4,
        Layer::ConnectV6 => FWPM_LAYER_ALE_AUTH_CONNECT_V6,
        Layer::RecvAcceptV4 => FWPM_LAYER_ALE_AUTH_RECV_ACCEPT_V4,
        Layer::RecvAcceptV6 => FWPM_LAYER_ALE_AUTH_RECV_ACCEPT_V6,
        Layer::ForwardV4 => FWPM_LAYER_IPFORWARD_V4,
        Layer::ForwardV6 => FWPM_LAYER_IPFORWARD_V6,
    }
}

fn filter_matches<'a>(
    filter: &FWPM_FILTER0,
    spec: &'a FilterSpec,
    persistent: bool,
    apps: &mut HashMap<&'a Path, AppId>,
) -> Result<bool> {
    let action = match spec.action {
        Action::Permit => FWP_ACTION_PERMIT,
        Action::Block => FWP_ACTION_BLOCK,
    };
    let flags = FWPM_FILTER_FLAG_PERSISTENT
        | FWPM_FILTER_FLAG_BOOTTIME
        | FWPM_FILTER_FLAG_DISABLED
        | FWPM_FILTER_FLAG_CLEAR_ACTION_RIGHT;
    let expected_flags = u32::from(persistent) * FWPM_FILTER_FLAG_PERSISTENT;
    // SAFETY: only read the union member selected by the reported weight type.
    if !same_key(filter.layerKey, layer_key(spec.layer))
        || filter.action.r#type != action
        || filter.flags & flags != expected_flags
        || filter.weight.r#type != FWP_UINT8
        || unsafe { filter.weight.Anonymous.uint8 } != spec.weight
        || filter.numFilterConditions as usize != spec.conds.len()
    {
        return Ok(false);
    }
    if spec.conds.is_empty() {
        return Ok(true);
    }
    if filter.filterCondition.is_null() {
        return Ok(false);
    }
    // SAFETY: the count and buffer belong to the live WFP enumeration record.
    let actual = unsafe { std::slice::from_raw_parts(filter.filterCondition, spec.conds.len()) };
    let mut store = CondStore::default();
    // Ordering can differ on readback. Each expected condition must consume
    // its own record; one match cannot stand in for two conditions.
    let mut unmatched = spec
        .conds
        .iter()
        .map(|condition| store.condition(condition, apps))
        .collect::<Result<Vec<_>>>()?;
    for condition in actual {
        let Some(index) = unmatched
            .iter()
            .position(|expected| conditions_match(condition, expected))
        else {
            return Ok(false);
        };
        unmatched.swap_remove(index);
    }
    Ok(true)
}

fn conditions_match(actual: &FWPM_FILTER_CONDITION0, expected: &FWPM_FILTER_CONDITION0) -> bool {
    let a = &actual.conditionValue;
    let b = &expected.conditionValue;
    if !same_key(actual.fieldKey, expected.fieldKey)
        || actual.matchType != expected.matchType
        || a.r#type != b.r#type
    {
        return false;
    }
    // SAFETY: matching type tags select the union members. Their pointees are
    // kept alive by the current WFP page or the expected condition's backing store.
    unsafe {
        match a.r#type {
            FWP_UINT8 => a.Anonymous.uint8 == b.Anonymous.uint8,
            FWP_UINT16 => a.Anonymous.uint16 == b.Anonymous.uint16,
            FWP_UINT32 => a.Anonymous.uint32 == b.Anonymous.uint32,
            FWP_UINT64 => a
                .Anonymous
                .uint64
                .as_ref()
                .zip(b.Anonymous.uint64.as_ref())
                .is_some_and(|(a, b)| a == b),
            FWP_V4_ADDR_MASK => a
                .Anonymous
                .v4AddrMask
                .as_ref()
                .zip(b.Anonymous.v4AddrMask.as_ref())
                .is_some_and(|(a, b)| a.addr == b.addr && a.mask == b.mask),
            FWP_V6_ADDR_MASK => a
                .Anonymous
                .v6AddrMask
                .as_ref()
                .zip(b.Anonymous.v6AddrMask.as_ref())
                .is_some_and(|(a, b)| a.addr == b.addr && a.prefixLength == b.prefixLength),
            FWP_BYTE_BLOB_TYPE => a
                .Anonymous
                .byteBlob
                .as_ref()
                .zip(b.Anonymous.byteBlob.as_ref())
                .is_some_and(|(a, b)| {
                    if a.size != b.size || a.size == 0 || a.data.is_null() || b.data.is_null() {
                        return false;
                    }
                    std::slice::from_raw_parts(a.data, a.size as usize)
                        == std::slice::from_raw_parts(b.data, b.size as usize)
                }),
            _ => false,
        }
    }
}

#[derive(Default)]
#[allow(clippy::vec_box)]
struct CondStore {
    u64s: Vec<Box<u64>>,
    v4: Vec<Box<FWP_V4_ADDR_AND_MASK>>,
    v6: Vec<Box<FWP_V6_ADDR_AND_MASK>>,
}

impl CondStore {
    fn condition<'a>(
        &mut self,
        c: &'a Cond,
        apps: &mut HashMap<&'a Path, AppId>,
    ) -> Result<FWPM_FILTER_CONDITION0> {
        let mut fc: FWPM_FILTER_CONDITION0 = unsafe { std::mem::zeroed() };
        fc.matchType = FWP_MATCH_EQUAL;
        let v = &mut fc.conditionValue;
        match c {
            Cond::App(path) => {
                let app = match apps.entry(path) {
                    Entry::Occupied(entry) => entry.into_mut(),
                    Entry::Vacant(entry) => entry.insert(AppId::from_path(path)?),
                };
                fc.fieldKey = FWPM_CONDITION_ALE_APP_ID;
                v.r#type = FWP_BYTE_BLOB_TYPE;
                v.Anonymous.byteBlob = app.0;
            }
            Cond::LocalInterface(luid) => {
                let mut b = Box::new(*luid);
                fc.fieldKey = FWPM_CONDITION_IP_LOCAL_INTERFACE;
                v.r#type = FWP_UINT64;
                v.Anonymous.uint64 = &mut *b;
                self.u64s.push(b);
            }
            Cond::Loopback => {
                fc.fieldKey = FWPM_CONDITION_FLAGS;
                fc.matchType = FWP_MATCH_FLAGS_ALL_SET;
                v.r#type = FWP_UINT32;
                v.Anonymous.uint32 = FWP_CONDITION_FLAG_IS_LOOPBACK;
            }
            Cond::Protocol(protocol) => {
                fc.fieldKey = FWPM_CONDITION_IP_PROTOCOL;
                v.r#type = FWP_UINT8;
                v.Anonymous.uint8 = *protocol;
            }
            Cond::LocalPort(port) | Cond::RemotePort(port) => {
                fc.fieldKey = match c {
                    Cond::LocalPort(_) => FWPM_CONDITION_IP_LOCAL_PORT,
                    _ => FWPM_CONDITION_IP_REMOTE_PORT,
                };
                v.r#type = FWP_UINT16;
                v.Anonymous.uint16 = *port;
            }
            Cond::RemoteNet((IpAddr::V4(ip), prefix)) => {
                if *prefix > 32 {
                    return Err(WfpError::InvalidPrefix);
                }
                let mut b = Box::new(FWP_V4_ADDR_AND_MASK {
                    addr: u32::from(*ip),
                    mask: crate::plan::v4_mask(*prefix),
                });
                fc.fieldKey = FWPM_CONDITION_IP_REMOTE_ADDRESS;
                v.r#type = FWP_V4_ADDR_MASK;
                v.Anonymous.v4AddrMask = &mut *b;
                self.v4.push(b);
            }
            Cond::RemoteNet((IpAddr::V6(ip), prefix)) => {
                if *prefix > 128 {
                    return Err(WfpError::InvalidPrefix);
                }
                let mut b = Box::new(FWP_V6_ADDR_AND_MASK {
                    addr: ip.octets(),
                    prefixLength: *prefix,
                });
                fc.fieldKey = FWPM_CONDITION_IP_REMOTE_ADDRESS;
                v.r#type = FWP_V6_ADDR_MASK;
                v.Anonymous.v6AddrMask = &mut *b;
                self.v6.push(b);
            }
        }
        Ok(fc)
    }
}

struct AppId(*mut FWP_BYTE_BLOB);

impl AppId {
    fn from_path(path: &Path) -> Result<Self> {
        let w: Vec<u16> = path.as_os_str().encode_wide().chain(Some(0)).collect();
        let mut blob: *mut FWP_BYTE_BLOB = null_mut();
        let code = unsafe { FwpmGetAppIdFromFileName0(w.as_ptr(), &mut blob) };
        if matches!(code, ERROR_FILE_NOT_FOUND | ERROR_PATH_NOT_FOUND) {
            return Err(WfpError::MissingAppPath(path.to_path_buf()));
        }
        check("FwpmGetAppIdFromFileName0", code)?;
        Ok(Self(blob))
    }
}

impl Drop for AppId {
    fn drop(&mut self) {
        unsafe { FwpmFreeMemory0(&mut self.0 as *mut _ as *mut *mut c_void) };
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn readback_checks_conditions_even_when_counts_match() {
        let mut store = CondStore::default();
        let mut apps = HashMap::new();
        let original = Cond::LocalInterface(7);
        let different = Cond::LocalInterface(8);
        let mut actual = store.condition(&original, &mut apps).unwrap();
        let mut filter = FWPM_FILTER0 {
            layerKey: layer_key(Layer::ConnectV4),
            flags: FWPM_FILTER_FLAG_PERSISTENT,
            numFilterConditions: 1,
            filterCondition: &mut actual,
            ..Default::default()
        };
        filter.action.r#type = FWP_ACTION_PERMIT;
        filter.weight.r#type = FWP_UINT8;
        filter.weight.Anonymous.uint8 = 15;
        let mut spec = FilterSpec {
            name: "test interface",
            layer: Layer::ConnectV4,
            weight: 15,
            action: Action::Permit,
            conds: vec![original],
        };
        assert!(filter_matches(&filter, &spec, true, &mut HashMap::new()).unwrap());
        spec.conds[0] = different;
        assert!(!filter_matches(&filter, &spec, true, &mut HashMap::new()).unwrap());
    }

    #[test]
    fn invalid_address_prefixes_are_rejected_before_registration() {
        let mut store = CondStore::default();
        for condition in [
            Cond::RemoteNet(("192.0.2.0".parse().unwrap(), 33)),
            Cond::RemoteNet(("2001:db8::".parse().unwrap(), 129)),
        ] {
            assert!(matches!(
                store.condition(&condition, &mut HashMap::new()),
                Err(WfpError::InvalidPrefix)
            ));
        }
    }

    #[test]
    fn readback_requires_one_distinct_record_for_each_expected_condition() {
        let port = Cond::RemotePort(443);
        let protocol = Cond::Protocol(6);
        let mut store = CondStore::default();
        let mut apps = HashMap::new();
        let mut conditions = [
            store.condition(&protocol, &mut apps).unwrap(),
            store.condition(&port, &mut apps).unwrap(),
        ];
        let mut filter = FWPM_FILTER0 {
            layerKey: layer_key(Layer::ConnectV4),
            numFilterConditions: 2,
            filterCondition: conditions.as_mut_ptr(),
            ..Default::default()
        };
        filter.action.r#type = FWP_ACTION_BLOCK;
        filter.weight.r#type = FWP_UINT8;
        filter.weight.Anonymous.uint8 = 10;
        let mut spec = FilterSpec {
            name: "test readback",
            layer: Layer::ConnectV4,
            action: Action::Block,
            weight: 10,
            conds: vec![port.clone(), protocol],
        };
        assert!(filter_matches(&filter, &spec, false, &mut HashMap::new()).unwrap());
        spec.conds[1] = port;
        assert!(!filter_matches(&filter, &spec, false, &mut HashMap::new()).unwrap());
    }
}
